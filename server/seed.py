#!/usr/bin/env python3
"""Seed or reset the materials database from sample/materials.json."""

from db import ensure_seeded, init_db, seed_from_json


if __name__ == '__main__':
    init_db()
    count = seed_from_json()
    print(f'Seeded {count} materials into data/prices.db')
