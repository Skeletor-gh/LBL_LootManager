#!/usr/bin/env python3
"""Validates the examples and the viewer's data against the schemas. Run: python3 tests/test_schemas.py"""
import json, os, sys
from jsonschema import Draft202012Validator
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def load(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as f:
        return json.load(f)
pairs = [("export", ("schema", "examples", "export.example.json")),
         ("import", ("schema", "examples", "import.example.json")),
         ("viewer", ("viewer", "data.json"))]
bad = 0
for name, path in pairs:
    schema = load("schema", f"{name}.schema.json")
    Draft202012Validator.check_schema(schema)
    errors = list(Draft202012Validator(schema).iter_errors(load(*path)))
    for e in errors[:10]:
        print(f"{'/'.join(path)}: {'/'.join(map(str, e.absolute_path))}: {e.message}")
    bad += len(errors)
    print(f"{name}: {'ok' if not errors else str(len(errors)) + ' errors'}")
sys.exit(1 if bad else 0)
