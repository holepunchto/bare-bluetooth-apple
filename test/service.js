const test = require('brittle')
const Service = require('../lib/service')
const Characteristic = require('../lib/characteristic')

test('construction with uuid only', (t) => {
  const svc = new Service('1234')
  t.is(svc.uuid, '1234')
  t.alike(svc.characteristics, [])
  t.is(svc.primary, true)
})

test('construction with characteristics', (t) => {
  const charA = new Characteristic('AAAA', { read: true })
  const charB = new Characteristic('BBBB', { write: true })
  const svc = new Service('1234', [charA, charB])

  t.is(svc.characteristics.length, 2)
  t.is(svc.characteristics[0], charA)
  t.is(svc.characteristics[1], charB)
})

test('primary defaults to true', (t) => {
  const svc = new Service('1234')
  t.is(svc.primary, true)
})

test('primary can be set to false', (t) => {
  const svc = new Service('1234', [], { primary: false })
  t.is(svc.primary, false)
})

test('null characteristics defaults to empty array', (t) => {
  const svc = new Service('1234', null)
  t.alike(svc.characteristics, [])
})

test('rejects a uuid that is not full or short form', (t) => {
  for (const uuid of [null, 180, 'not-a-uuid']) {
    t.exception.all(() => new Service(uuid), /uuid must be a 128-bit or short 16-bit UUID string/)
  }
})

test('rejects characteristics that is not an array', (t) => {
  t.exception.all(() => new Service('1234', 'nope'), /characteristics must be an array/)
})

test('rejects a non-boolean primary option', (t) => {
  t.exception.all(() => new Service('1234', [], { primary: 1 }), /primary must be a boolean/)
})
