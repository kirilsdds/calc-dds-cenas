import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(ROOT_DIR, 'data', 'prices.db')
SEED_PATH = os.path.join(ROOT_DIR, 'sample', 'materials.json')


def get_connection():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys = ON')
    return conn


def init_db():
    with get_connection() as conn:
        conn.execute('''
            CREATE TABLE IF NOT EXISTS material_groups (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')
        conn.execute('''
            CREATE TABLE IF NOT EXISTS materials (
                id TEXT PRIMARY KEY,
                group_id TEXT,
                name TEXT NOT NULL,
                width_mm INTEGER,
                height_mm INTEGER,
                area_m2 REAL,
                provider TEXT,
                price_per_m2 REAL NOT NULL DEFAULT 0,
                price_per_sheet REAL,
                price_raw TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (group_id) REFERENCES material_groups(id) ON DELETE SET NULL
            )
        ''')
        _ensure_column(conn, 'materials', 'group_id', 'TEXT')
        conn.commit()


def _ensure_column(conn, table, column, col_type):
    columns = {row[1] for row in conn.execute(f'PRAGMA table_info({table})')}
    if column not in columns:
        conn.execute(f'ALTER TABLE {table} ADD COLUMN {column} {col_type}')


def _now():
    return datetime.now(timezone.utc).isoformat()


def _build_prices(price_m2, price_sheet, provider):
    return [{
        'raw_part': f'{price_m2:.2f} €/m²',
        'value': price_m2,
        'unit': 'm2',
        'provider': provider,
        'price_per_m2': price_m2,
        'price_per_sheet': price_sheet
    }]


def _row_to_material(row):
    if row is None:
        return None

    price_m2 = row['price_per_m2'] or 0
    price_sheet = row['price_per_sheet']
    provider = row['provider'] or 'Unknown'

    return {
        'id': row['id'],
        'group_id': row['group_id'],
        'group_name': row['group_name'] if 'group_name' in row.keys() else None,
        'name': row['name'],
        'width_mm': row['width_mm'],
        'height_mm': row['height_mm'],
        'area_m2': row['area_m2'],
        'provider': provider,
        'price_per_m2': price_m2,
        'price_per_sheet': price_sheet,
        'price_raw': row['price_raw'] or '',
        'prices': _build_prices(price_m2, price_sheet, provider)
    }


def _primary_price_from_seed(material):
    prices = material.get('prices') or []
    if not prices:
        return {
            'provider': 'Unknown',
            'price_per_m2': 0,
            'price_per_sheet': None
        }

    kviller = next((p for p in prices if p.get('provider') == 'Kviller'), None)
    primary = kviller or prices[0]
    return {
        'provider': primary.get('provider') or 'Unknown',
        'price_per_m2': primary.get('price_per_m2') or 0,
        'price_per_sheet': primary.get('price_per_sheet')
    }


def normalize_material(data):
    width = int(data['width_mm']) if data.get('width_mm') else None
    height = int(data['height_mm']) if data.get('height_mm') else None
    area = round((width * height) / 1_000_000, 4) if width and height else None

    price_m2 = float(data.get('price_per_m2') or 0)
    price_sheet = data.get('price_per_sheet')
    price_sheet = float(price_sheet) if price_sheet not in (None, '') else None

    if area:
        if price_sheet is None and price_m2 > 0:
            price_sheet = round(price_m2 * area, 2)
        elif price_m2 == 0 and price_sheet and price_sheet > 0:
            price_m2 = round(price_sheet / area, 2)

    provider = (data.get('provider') or '').strip() or 'Unknown'
    name = (data.get('name') or '').strip()

    price_raw = (
        f'{price_m2:.2f} €/m² / {price_sheet:.2f} €/loksne'
        if area and price_sheet is not None
        else f'{price_m2:.2f} €/m²'
    )

    now = _now()

    return {
        'id': data.get('id') or str(uuid.uuid4()),
        'group_id': data.get('group_id'),
        'name': name,
        'width_mm': width,
        'height_mm': height,
        'area_m2': area,
        'provider': provider,
        'price_per_m2': price_m2,
        'price_per_sheet': price_sheet,
        'price_raw': price_raw,
        'created_at': data.get('created_at') or now,
        'updated_at': now
    }


def _materials_query():
    return '''
        SELECT m.*, g.name AS group_name
        FROM materials m
        LEFT JOIN material_groups g ON g.id = m.group_id
    '''


def list_materials():
    with get_connection() as conn:
        rows = conn.execute(
            _materials_query() + ' ORDER BY COALESCE(g.name, m.name) COLLATE NOCASE, m.name COLLATE NOCASE'
        ).fetchall()
    return [_row_to_material(row) for row in rows]


def get_material(material_id):
    with get_connection() as conn:
        row = conn.execute(
            _materials_query() + ' WHERE m.id = ?',
            (material_id,)
        ).fetchone()
    return _row_to_material(row)


def get_group_variants(group_id):
    with get_connection() as conn:
        rows = conn.execute(
            _materials_query() + ' WHERE m.group_id = ? ORDER BY m.area_m2 DESC, m.name COLLATE NOCASE',
            (group_id,)
        ).fetchall()
    return [_row_to_material(row) for row in rows]


def list_groups():
    with get_connection() as conn:
        rows = conn.execute('''
            SELECT g.*, COUNT(m.id) AS variant_count
            FROM material_groups g
            LEFT JOIN materials m ON m.group_id = g.id
            GROUP BY g.id
            ORDER BY g.name COLLATE NOCASE
        ''').fetchall()

    groups = []
    for row in rows:
        groups.append({
            'id': row['id'],
            'name': row['name'],
            'variant_count': row['variant_count'],
            'variants': get_group_variants(row['id'])
        })
    return groups


def get_group(group_id):
    with get_connection() as conn:
        row = conn.execute(
            'SELECT * FROM material_groups WHERE id = ?',
            (group_id,)
        ).fetchone()
    if not row:
        return None
    return {
        'id': row['id'],
        'name': row['name'],
        'variant_count': len(get_group_variants(group_id)),
        'variants': get_group_variants(group_id)
    }


def get_or_create_group_by_name(name):
    clean_name = (name or '').strip()
    if not clean_name:
        return None

    with get_connection() as conn:
        row = conn.execute(
            'SELECT * FROM material_groups WHERE name = ? COLLATE NOCASE',
            (clean_name,)
        ).fetchone()
        if row:
            return row['id']

        group_id = str(uuid.uuid4())
        now = _now()
        conn.execute(
            'INSERT INTO material_groups (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
            (group_id, clean_name, now, now)
        )
        conn.commit()
        return group_id


def create_group(data):
    name = (data.get('name') or '').strip()
    if not name:
        raise ValueError('Group name is required')

    group_id = str(uuid.uuid4())
    now = _now()
    with get_connection() as conn:
        conn.execute(
            'INSERT INTO material_groups (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
            (group_id, name, now, now)
        )
        conn.commit()
    return get_group(group_id)


def update_group(group_id, data):
    name = (data.get('name') or '').strip()
    if not name:
        raise ValueError('Group name is required')

    with get_connection() as conn:
        row = conn.execute(
            'SELECT id FROM material_groups WHERE id = ?',
            (group_id,)
        ).fetchone()
        if not row:
            return None
        conn.execute(
            'UPDATE material_groups SET name = ?, updated_at = ? WHERE id = ?',
            (name, _now(), group_id)
        )
        conn.commit()
    return get_group(group_id)


def delete_group(group_id):
    with get_connection() as conn:
        row = conn.execute(
            'SELECT id FROM material_groups WHERE id = ?',
            (group_id,)
        ).fetchone()
        if not row:
            return False
        conn.execute('UPDATE materials SET group_id = NULL WHERE group_id = ?', (group_id,))
        conn.execute('DELETE FROM material_groups WHERE id = ?', (group_id,))
        conn.commit()
        return True


def create_material(data):
    material = normalize_material(data)
    with get_connection() as conn:
        conn.execute('''
            INSERT INTO materials (
                id, group_id, name, width_mm, height_mm, area_m2, provider,
                price_per_m2, price_per_sheet, price_raw, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            material['id'], material['group_id'], material['name'], material['width_mm'],
            material['height_mm'], material['area_m2'], material['provider'],
            material['price_per_m2'], material['price_per_sheet'], material['price_raw'],
            material['created_at'], material['updated_at']
        ))
        conn.commit()
    return get_material(material['id'])


def update_material(material_id, data):
    with get_connection() as conn:
        row = conn.execute(
            'SELECT created_at FROM materials WHERE id = ?',
            (material_id,)
        ).fetchone()
    if not row:
        return None

    material = normalize_material({
        **data,
        'id': material_id,
        'created_at': row['created_at']
    })
    with get_connection() as conn:
        conn.execute('''
            UPDATE materials SET
                group_id = ?, name = ?, width_mm = ?, height_mm = ?, area_m2 = ?, provider = ?,
                price_per_m2 = ?, price_per_sheet = ?, price_raw = ?, updated_at = ?
            WHERE id = ?
        ''', (
            material['group_id'], material['name'], material['width_mm'], material['height_mm'],
            material['area_m2'], material['provider'], material['price_per_m2'],
            material['price_per_sheet'], material['price_raw'], material['updated_at'], material_id
        ))
        conn.commit()
    return get_material(material_id)


def delete_material(material_id):
    with get_connection() as conn:
        cursor = conn.execute('DELETE FROM materials WHERE id = ?', (material_id,))
        conn.commit()
        return cursor.rowcount > 0


def clear_all():
    with get_connection() as conn:
        conn.execute('DELETE FROM materials')
        conn.execute('DELETE FROM material_groups')
        conn.commit()


def seed_from_json(path=SEED_PATH):
    with open(path, encoding='utf-8') as f:
        materials = json.load(f)

    clear_all()
    group_cache = {}

    with get_connection() as conn:
        for item in materials:
            price = _primary_price_from_seed(item)
            group_name = (item.get('group_name') or '').strip()
            group_id = None

            if group_name:
                if group_name not in group_cache:
                    group_cache[group_name] = str(uuid.uuid4())
                    now = _now()
                    conn.execute(
                        'INSERT INTO material_groups (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
                        (group_cache[group_name], group_name, now, now)
                    )
                group_id = group_cache[group_name]

            material = normalize_material({
                'name': item.get('name'),
                'group_id': group_id,
                'width_mm': item.get('width_mm'),
                'height_mm': item.get('height_mm'),
                'provider': price['provider'],
                'price_per_m2': price['price_per_m2'],
                'price_per_sheet': price['price_per_sheet']
            })
            conn.execute('''
                INSERT INTO materials (
                    id, group_id, name, width_mm, height_mm, area_m2, provider,
                    price_per_m2, price_per_sheet, price_raw, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                material['id'], material['group_id'], material['name'], material['width_mm'],
                material['height_mm'], material['area_m2'], material['provider'],
                material['price_per_m2'], material['price_per_sheet'], material['price_raw'],
                material['created_at'], material['updated_at']
            ))
        conn.commit()

    return len(materials)


def ensure_seeded():
    init_db()
    with get_connection() as conn:
        count = conn.execute('SELECT COUNT(*) FROM materials').fetchone()[0]
    if count == 0:
        return seed_from_json()
    return count
