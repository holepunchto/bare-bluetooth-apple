const test = require('brittle')
const Characteristic = require('../lib/characteristic')

const UUID = '00000000-0000-0000-0000-000000000000'

test('default construction has no properties', (t) => {
  const char = new Characteristic(UUID)
  t.is(char.properties, 0)
  t.is(char.permissions, null)
  t.is(char.value, null)
  t.is(char.uuid, UUID)
})

test('read option sets PROPERTY_READ bit', (t) => {
  const char = new Characteristic('0000', { read: true })
  t.ok(char.properties & Characteristic.PROPERTY_READ)
})

test('write option sets PROPERTY_WRITE bit', (t) => {
  const char = new Characteristic('0000', { write: true })
  t.ok(char.properties & Characteristic.PROPERTY_WRITE)
})

test('writeWithoutResponse option sets PROPERTY_WRITE_WITHOUT_RESPONSE bit', (t) => {
  const char = new Characteristic('0000', { writeWithoutResponse: true })
  t.ok(char.properties & Characteristic.PROPERTY_WRITE_WITHOUT_RESPONSE)
})

test('notify option sets PROPERTY_NOTIFY bit', (t) => {
  const char = new Characteristic('0000', { notify: true })
  t.ok(char.properties & Characteristic.PROPERTY_NOTIFY)
})

test('indicate option sets PROPERTY_INDICATE bit', (t) => {
  const char = new Characteristic('0000', { indicate: true })
  t.ok(char.properties & Characteristic.PROPERTY_INDICATE)
})

test('multiple options compose into bitmask', (t) => {
  const char = new Characteristic('0000', { read: true, write: true, notify: true })
  const expected =
    Characteristic.PROPERTY_READ | Characteristic.PROPERTY_WRITE | Characteristic.PROPERTY_NOTIFY
  t.is(char.properties, expected)
})

test('explicit permissions override inference', (t) => {
  const char = new Characteristic('0000', { permissions: 0x04 })
  t.is(char.permissions, 0x04)
})

test('value is stored', (t) => {
  const data = new Uint8Array([0x01, 0x02])
  const char = new Characteristic('0000', { value: data })
  t.alike(char.value, data)
})

test('a local characteristic accepts a value', (t) => {
  const data = new Uint8Array([0x01, 0x02])
  const char = new Characteristic('0000', { value: data })
  const newData = new Uint8Array([0x03])

  char.value = newData

  t.alike(char.value, newData)
})

test('property constants are correct', (t) => {
  t.is(Characteristic.PROPERTY_READ, 0x02)
  t.is(Characteristic.PROPERTY_WRITE_WITHOUT_RESPONSE, 0x04)
  t.is(Characteristic.PROPERTY_WRITE, 0x08)
  t.is(Characteristic.PROPERTY_NOTIFY, 0x10)
  t.is(Characteristic.PROPERTY_INDICATE, 0x20)
})

test('rejects a uuid that is not full or short form', (t) => {
  for (const uuid of [null, 180, 'not-a-uuid', '0000-0000-0000-0000']) {
    t.exception.all(
      () => new Characteristic(uuid),
      /uuid must be a 128-bit or short 16-bit UUID string/
    )
  }
})

test('rejects a non-object options argument', (t) => {
  t.exception.all(() => new Characteristic('180D', null), /opts must be an object/)
})

test('rejects non-boolean property options', (t) => {
  for (const opts of [{ read: 1 }, { write: 'yes' }, { notify: 1 }]) {
    const flag = Object.keys(opts)[0]
    t.exception.all(() => new Characteristic('180D', opts), new RegExp(flag + ' must be a boolean'))
  }
})

test('rejects out-of-range permissions', (t) => {
  for (const permissions of [-1, 0x10, 1.5]) {
    t.exception.all(
      () => new Characteristic('180D', { permissions }),
      /permissions must be (from 0 to 15|an integer)/
    )
  }
})

test('rejects a value that is not a Uint8Array', (t) => {
  t.exception.all(() => new Characteristic('180D', { value: 'data' }), /value must be a Uint8Array/)
})

test('value setter rejects a non-Uint8Array value', (t) => {
  const char = new Characteristic('180D')

  t.exception.all(() => {
    char.value = 'data'
  }, /value must be a Uint8Array/)
})
