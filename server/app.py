import os

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

from db import (
    create_group,
    create_material,
    delete_group,
    delete_material,
    ensure_seeded,
    get_group,
    get_material,
    init_db,
    list_groups,
    list_materials,
    seed_from_json,
    update_group,
    update_material,
)

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

app = Flask(__name__, static_folder=ROOT_DIR, static_url_path='')
CORS(app)


@app.before_request
def setup_database():
    if not getattr(app, '_db_ready', False):
        init_db()
        ensure_seeded()
        app._db_ready = True


@app.route('/')
def index():
    return send_from_directory(ROOT_DIR, 'index.html')


@app.route('/api/materials', methods=['GET'])
def api_list_materials():
    return jsonify(list_materials())


@app.route('/api/materials/<material_id>', methods=['GET'])
def api_get_material(material_id):
    material = get_material(material_id)
    if not material:
        return jsonify({'error': 'Material not found'}), 404
    return jsonify(material)


@app.route('/api/materials', methods=['POST'])
def api_create_material():
    payload = request.get_json(silent=True) or {}
    if not (payload.get('name') or '').strip():
        return jsonify({'error': 'Name is required'}), 400
    material = create_material(payload)
    return jsonify(material), 201


@app.route('/api/materials/<material_id>', methods=['PUT'])
def api_update_material(material_id):
    payload = request.get_json(silent=True) or {}
    material = update_material(material_id, payload)
    if not material:
        return jsonify({'error': 'Material not found'}), 404
    return jsonify(material)


@app.route('/api/materials/<material_id>', methods=['DELETE'])
def api_delete_material(material_id):
    deleted = delete_material(material_id)
    if not deleted:
        return jsonify({'error': 'Material not found'}), 404
    return jsonify({'ok': True})


@app.route('/api/materials/reset', methods=['POST'])
def api_reset_materials():
    # Reset endpoint intentionally disabled: it clears materials/groups tables
    # and re-seeds from sample JSON, which overwrites permanent DB prices.
    return jsonify({
        'error': 'Noklusējuma atjaunošana ir atspējota. Cenas tiek saglabātas DB.'
    }), 403


@app.route('/api/groups', methods=['GET'])
def api_list_groups():
    return jsonify(list_groups())


@app.route('/api/groups/<group_id>', methods=['GET'])
def api_get_group(group_id):
    group = get_group(group_id)
    if not group:
        return jsonify({'error': 'Group not found'}), 404
    return jsonify(group)


@app.route('/api/groups', methods=['POST'])
def api_create_group():
    payload = request.get_json(silent=True) or {}
    try:
        group = create_group(payload)
    except ValueError as exc:
        return jsonify({'error': str(exc)}), 400
    return jsonify(group), 201


@app.route('/api/groups/<group_id>', methods=['PUT'])
def api_update_group(group_id):
    payload = request.get_json(silent=True) or {}
    try:
        group = update_group(group_id, payload)
    except ValueError as exc:
        return jsonify({'error': str(exc)}), 400
    if not group:
        return jsonify({'error': 'Group not found'}), 404
    return jsonify(group)


@app.route('/api/groups/<group_id>', methods=['DELETE'])
def api_delete_group(group_id):
    deleted = delete_group(group_id)
    if not deleted:
        return jsonify({'error': 'Group not found'}), 404
    return jsonify({'ok': True})


if __name__ == '__main__':
    init_db()
    ensure_seeded()
    app.run(host='0.0.0.0', port=8080, debug=True)
