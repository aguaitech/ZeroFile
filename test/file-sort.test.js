const { test } = require('node:test')
const assert = require('node:assert/strict')
const sort = require('../src/file-sort')
const items = [
  { name: 'z', kind: 'dir', size: 512, mtime: 100 },
  { name: 'file10', kind: 'file', size: 2, mtime: 500 },
  { name: 'a', kind: 'dir', size: 8192, mtime: 200 },
  { name: 'file2', kind: 'file', size: 1024, mtime: 400 },
  { name: 'file3', kind: 'file', size: 0, mtime: 0 },
  { name: 'file4', kind: 'file', size: 2, mtime: 400 },
  { name: 'link', kind: 'other' },
]
function ordered(key, order) {
  return [...items].sort(sort.compare({ key, order }, 'en-US')).map((i) => i.name)
}
test('Name sorting is natural and keeps folders first in both directions', () => {
  assert.deepEqual(ordered('name', 'asc'), ['a', 'z', 'file2', 'file3', 'file4', 'file10', 'link'])
  assert.deepEqual(ordered('name', 'desc'), ['z', 'a', 'link', 'file10', 'file4', 'file3', 'file2'])
})
test('Sizes compare bytes, ignore directory metadata and break ties by name', () => {
  assert.deepEqual(ordered('size', 'desc'), ['a', 'z', 'file2', 'file4', 'file10', 'file3', 'link'])
  assert.deepEqual(ordered('size', 'asc'), ['a', 'z', 'file3', 'file4', 'file10', 'file2', 'link'])
})
test('Modification time compares timestamps including epoch zero and puts unknown dates last', () => {
  assert.deepEqual(ordered('mtime', 'desc'), [
    'a',
    'z',
    'file10',
    'file2',
    'file4',
    'file3',
    'link',
  ])
  assert.deepEqual(ordered('mtime', 'asc'), ['z', 'a', 'file3', 'file2', 'file4', 'file10', 'link'])
})
test('Column defaults and toggles work independently', () => {
  const name = sort.next('name')
  assert.equal(name.order, 'asc')
  assert.equal(sort.next('name', name).order, 'desc')
  const size = sort.next('size', name)
  assert.equal(size.order, 'desc')
  assert.equal(sort.next('size', size).order, 'asc')
  assert.equal(sort.next('mtime', size).order, 'desc')
  assert(!sort.valid('path', 'asc'))
  assert(!sort.valid('size', 'reverse'))
})
