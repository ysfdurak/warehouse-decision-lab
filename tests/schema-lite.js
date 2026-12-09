/*
 * Küçük JSON Schema doğrulayıcı (test amaçlı; bağımlılıksız). Desteklenen: type, enum, required, properties,
 * additionalProperties (şema), items, minimum, exclusiveMinimum, minLength, pattern, $ref (#/$defs/...).
 * Python tarafında aynı mantık tests/test_python_sqlite.py içinde (schema_errors) — iki dil aynı sözleşmeyi sınar.
 */
'use strict';
function typeOk(v, t) {
  return [].concat(t).some(function (x) {
    if (x === 'null') return v === null; if (x === 'integer') return Number.isInteger(v); if (x === 'number') return typeof v === 'number' && isFinite(v);
    if (x === 'array') return Array.isArray(v); if (x === 'object') return v !== null && typeof v === 'object' && !Array.isArray(v); return typeof v === x;
  });
}
function validate(schema, value, root, path, errs) {
  root = root || schema; path = path || '$'; errs = errs || [];
  if (errs.length > 20) return errs;
  if (schema.$ref) { var ref = schema.$ref.replace('#/', '').split('/').reduce(function (o, k) { return o[k]; }, root); return validate(ref, value, root, path, errs); }
  if (schema.type && !typeOk(value, schema.type)) { errs.push(path + ': tip ' + JSON.stringify(schema.type) + ' bekleniyordu'); return errs; }
  if (schema.enum && schema.enum.indexOf(value) < 0) errs.push(path + ': ' + JSON.stringify(value) + ' izinli değerlerden değil');
  if (typeof value === 'number') { if (schema.minimum !== undefined && value < schema.minimum) errs.push(path + ': < minimum'); if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) errs.push(path + ': ≤ exclusiveMinimum'); }
  if (typeof value === 'string') { if (schema.minLength && value.length < schema.minLength) errs.push(path + ': çok kısa'); if (schema.pattern && !new RegExp(schema.pattern).test(value)) errs.push(path + ': desene uymuyor'); }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    (schema.required || []).forEach(function (k) { if (!(k in value)) errs.push(path + ': "' + k + '" eksik'); });
    Object.keys(schema.properties || {}).forEach(function (k) { if (k in value && value[k] !== undefined) validate(schema.properties[k], value[k], root, path + '.' + k, errs); });
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object') Object.keys(value).forEach(function (k) { if (!(schema.properties || {})[k]) validate(schema.additionalProperties, value[k], root, path + '.' + k, errs); });
  }
  if (Array.isArray(value) && schema.items) value.forEach(function (x, i) { validate(schema.items, x, root, path + '[' + i + ']', errs); });
  return errs;
}
module.exports = { validate: validate };
