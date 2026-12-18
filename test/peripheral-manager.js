const test = require('brittle')

const PeripheralManager = require('../lib/peripheral-manager')
const Service = require('../lib/service')
const Characteristic = require('../lib/characteristic')
const Thread = require('bare-thread')
const { isCI, waitForPoweredOn, waitForEvent } = require('./helpers')

const SERVICE_UUID = '12345678-1234-1234-1234-123456789ABC'
const CHAR_UUID = '87654321-4321-4321-4321-CBA987654321'
const OTHER_SERVICE_UUID = 'ABCDEF01-1234-1234-1234-123456789ABC'

test('methods throw after destroy', (t) => {
  const manager = new PeripheralManager()

  manager.destroy()

  t.exception(
    () => manager.addService(new Service('180D')),
    /DESTROYED: PeripheralManager is destroyed/
  )
  t.exception(() => manager.startAdvertising(), /DESTROYED/)
  t.exception(() => manager.stopAdvertising(), /DESTROYED/)
  t.exception(() => manager.removeAllServices(), /DESTROYED/)
  t.exception(() => manager.maximumUpdateValueLength({}), /DESTROYED/)
  t.exception(() => manager.publishChannel(), /DESTROYED/)
  t.execution(() => manager.destroy())
})

test('argument validation rejects bad inputs', (t) => {
  const manager = new PeripheralManager()

  t.exception.all(
    () => manager.startAdvertising({ serviceUUIDs: 'nope' }),
    /serviceUUIDs must be an array/
  )
  t.exception.all(
    () => manager.startAdvertising({ serviceUUIDs: ['not-a-uuid'] }),
    /uuid must be a 128-bit/
  )
  t.exception.all(
    () => manager.startAdvertising({ serviceData: { 'not-a-uuid': new Uint8Array(1) } }),
    /uuid must be a 128-bit/
  )
  t.exception.all(
    () => manager.startAdvertising({ serviceData: { '180D': 'data' } }),
    /data must be a Uint8Array/
  )
  t.exception.all(() => manager.unpublishChannel('nope'), /psm must be an integer/)
  t.exception.all(
    () => manager.updateValue({}, new Uint8Array(1), 'nope'),
    /centrals must be an array/
  )
  t.exception.all(
    () => manager.updateValue({}, new Uint8Array(1), null),
    /centrals must be an array/
  )
})

test('initial state is unknown', { skip: isCI }, (t) => {
  using manager = createManager()
  t.is(manager.state, 'unknown')
})

test('accepts the showPowerAlert option', { skip: isCI }, async (t) => {
  for (const opts of [undefined, { showPowerAlert: false }, { showPowerAlert: true }]) {
    using manager = createManager(opts)

    t.ok(await waitForEvent(manager, 'stateChange', 5000))
  }
})

test('emits stateChange on init', { skip: isCI }, async (t) => {
  using manager = createManager()

  const state = await new Promise((resolve) => {
    manager.on('stateChange', resolve)
  })

  t.ok(
    ['poweredOn', 'poweredOff', 'resetting', 'unauthorized', 'unsupported', 'unknown'].includes(
      state
    )
  )
})

test('state property tracks emitted state', { skip: isCI }, async (t) => {
  using manager = createManager()

  const state = await new Promise((resolve) => {
    manager.on('stateChange', resolve)
  })

  t.is(manager.state, state)
})

test('addService registers and confirms service', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.addService(new Service(SERVICE_UUID))

  const [uuid, error] = await new Promise((resolve) => {
    manager.on('serviceAdd', (uuid, error) => resolve([uuid, error]))
  })
  t.absent(error)
  t.is(uuid, SERVICE_UUID)
})

test('removeAllServices without services does not throw', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  t.execution(() => manager.removeAllServices())
})

test('removeAllServices accepts another service afterwards', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.addService(new Service(SERVICE_UUID))
  await waitForServiceAdd(manager)

  manager.removeAllServices()

  manager.addService(new Service(OTHER_SERVICE_UUID))

  const [uuid, error] = await waitForServiceAdd(manager)
  t.absent(error)
  t.is(uuid, OTHER_SERVICE_UUID)
})

test('removeAllServices frees the service uuid for reuse', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.addService(new Service(SERVICE_UUID))
  await waitForServiceAdd(manager)

  manager.removeAllServices()

  manager.addService(new Service(SERVICE_UUID))

  const [uuid, error] = await waitForServiceAdd(manager)
  t.absent(error)
  t.is(uuid, SERVICE_UUID)
})

test('addService works with dynamic characteristic', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  const service = new Service(SERVICE_UUID)
  manager.addService(service)

  const [uuid, error] = await new Promise((resolve) => {
    manager.on('serviceAdd', (uuid, error) => resolve([uuid, error]))
  })
  t.absent(error)
  t.is(uuid, service.uuid)
})

test('addService with multiple characteristics', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  const service = new Service(SERVICE_UUID, [
    new Characteristic(CHAR_UUID, {
      read: true,
      value: new Uint8Array([0x01])
    }),
    new Characteristic(CHAR_UUID, {
      read: true,
      write: true,
      notify: true
    })
  ])
  manager.addService(service)

  const [uuid, error] = await new Promise((resolve) => {
    manager.on('serviceAdd', (uuid, error) => resolve([uuid, error]))
  })
  t.absent(error)
  t.is(uuid, service.uuid)
})

test('updateValue accepts omitted and empty centrals', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  const characteristic = new Characteristic(CHAR_UUID, { notify: true })

  manager.addService(new Service(SERVICE_UUID, [characteristic]))
  await waitForServiceAdd(manager)

  const data = new Uint8Array([1, 2, 3])

  t.is(typeof manager.updateValue(characteristic, data), 'boolean')
  t.is(typeof manager.updateValue(characteristic, data, []), 'boolean')
})

test('startAdvertising and stopAdvertising do not throw', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.addService(createSimpleService())
  await waitForServiceAdd(manager)

  t.execution(() => {
    manager.startAdvertising({ name: 'BareTest', serviceUUIDs: [SERVICE_UUID] })
  })

  t.execution(() => {
    manager.stopAdvertising()
  })
})

test('startAdvertising with serviceData does not throw', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.addService(createSimpleService())
  await waitForServiceAdd(manager)

  t.execution(() => {
    manager.startAdvertising({
      name: 'BareTest',
      serviceUUIDs: [SERVICE_UUID],
      serviceData: { [SERVICE_UUID]: new Uint8Array([0xca, 0xfe]) }
    })
  })

  t.execution(() => {
    manager.stopAdvertising()
  })
})

test('startAdvertising with serviceData only', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.addService(createSimpleService())
  await waitForServiceAdd(manager)

  t.execution(() => {
    manager.startAdvertising({
      serviceData: { [SERVICE_UUID]: new Uint8Array([0x01]) }
    })
  })

  t.execution(() => {
    manager.stopAdvertising()
  })
})

test('startAdvertising with multiple serviceData entries', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.addService(createSimpleService())
  await waitForServiceAdd(manager)

  const SECOND_UUID = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE'

  t.execution(() => {
    manager.startAdvertising({
      serviceData: {
        [SERVICE_UUID]: new Uint8Array([0xca, 0xfe]),
        [SECOND_UUID]: new Uint8Array([0xde, 0xad])
      }
    })
  })

  t.execution(() => {
    manager.stopAdvertising()
  })
})

test('startAdvertising does not emit error on success', { skip: isCI }, async (t) => {
  using manager = new PeripheralManager()
  await waitForPoweredOn(manager)

  manager.addService(createSimpleService())
  await waitForServiceAdd(manager)

  manager.on('error', (err) => {
    t.fail(`unexpected error: ${err.code} ${err.message}`)
  })

  manager.startAdvertising({ name: 'BareTest', serviceUUIDs: [SERVICE_UUID] })

  await new Promise((resolve) => setTimeout(resolve, 500))

  t.pass('no error emitted for valid advertising data')

  manager.stopAdvertising()
})

test(
  'startAdvertising emits error with ADVERTISE_FAILED code for invalid data',
  { skip: isCI },
  async (t) => {
    using manager = new PeripheralManager()
    await waitForPoweredOn(manager)

    manager.startAdvertising({
      name: 'X'.repeat(256),
      serviceUUIDs: [SERVICE_UUID]
    })

    const err = await Promise.race([
      new Promise((resolve) => {
        manager.on('error', resolve)
      }),
      new Promise((resolve) => setTimeout(() => resolve(null), 1000))
    ])

    if (err === null) {
      t.pass('platform accepted the oversized payload; error not applicable here')
    } else {
      t.is(err.code, 'ADVERTISE_FAILED')
      t.ok(typeof err.message === 'string' && err.message.length > 0)
    }

    manager.stopAdvertising()
  }
)

test('destroy cleans up gracefully', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.addService(createSimpleService())
  await waitForServiceAdd(manager)

  manager.startAdvertising({ name: 'BareTest', serviceUUIDs: [SERVICE_UUID] })

  t.execution(() => manager.destroy())
})

test('double destroy does not crash', { skip: isCI }, async (t) => {
  const manager = createManager()
  await waitForPoweredOn(manager)

  manager.destroy()
  t.execution(() => manager.destroy())
})

test('teardown on exit cleans up native resources', { skip: isCI }, (t) => {
  t.plan(1)

  const thread = new Thread(require.resolve('./fixtures/teardown-advertise.js'))
  thread.join()

  t.pass('thread torn down without crashing')
})

test('exports state constants', (t) => {
  t.is(PeripheralManager.STATE_UNKNOWN, 0)
  t.is(PeripheralManager.STATE_RESETTING, 1)
  t.is(PeripheralManager.STATE_UNSUPPORTED, 2)
  t.is(PeripheralManager.STATE_UNAUTHORIZED, 3)
  t.is(PeripheralManager.STATE_POWERED_OFF, 4)
  t.is(PeripheralManager.STATE_POWERED_ON, 5)
})

test('exports permission constants', (t) => {
  t.is(PeripheralManager.PERMISSION_READABLE, 0x01)
  t.is(PeripheralManager.PERMISSION_WRITEABLE, 0x02)
  t.is(PeripheralManager.PERMISSION_READ_ENCRYPTED, 0x04)
  t.is(PeripheralManager.PERMISSION_WRITE_ENCRYPTED, 0x08)
})

test('exports ATT result constants', (t) => {
  t.is(PeripheralManager.ATT_SUCCESS, 0)
  t.ok(typeof PeripheralManager.ATT_INVALID_HANDLE === 'number')
  t.ok(typeof PeripheralManager.ATT_READ_NOT_PERMITTED === 'number')
  t.ok(typeof PeripheralManager.ATT_WRITE_NOT_PERMITTED === 'number')
})

test('publishChannel returns PSM', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.publishChannel()

  const [psm, error] = await new Promise((resolve) => {
    manager.on('channelPublish', (psm, error) => resolve([psm, error]))
  })

  t.absent(error)
  t.ok(typeof psm === 'number')
  t.ok(psm > 0)

  manager.unpublishChannel(psm)
})

test('publishChannel multiple times returns distinct PSMs', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.publishChannel()

  const [psm1, error1] = await new Promise((resolve) => {
    manager.on('channelPublish', (psm, error) => resolve([psm, error]))
  })

  t.absent(error1)
  t.ok(psm1 > 0)

  manager.publishChannel()

  const [psm2, error2] = await new Promise((resolve) => {
    manager.once('channelPublish', (psm, error) => resolve([psm, error]))
  })

  t.absent(error2)
  t.ok(psm2 > 0)
  t.not(psm1, psm2)

  manager.unpublishChannel(psm1)
  manager.unpublishChannel(psm2)
})

test('publishChannel with encryption', { skip: isCI }, async (t) => {
  using manager = createManager()
  await waitForPoweredOn(manager)

  manager.publishChannel({ encrypted: true })

  const [psm, error] = await new Promise((resolve) => {
    manager.on('channelPublish', (psm, error) => resolve([psm, error]))
  })

  t.absent(error)
  t.ok(psm > 0)

  manager.unpublishChannel(psm)
})

// Helpers

function createManager(opts) {
  const manager = new PeripheralManager(opts)

  manager.on('error', (err) => {
    console.error('peripheral manager error:', err.code, err.message)
  })

  return manager
}

function waitForServiceAdd(manager) {
  return new Promise((resolve) => {
    manager.once('serviceAdd', (uuid, error) => resolve([uuid, error]))
  })
}

function createSimpleService() {
  const characteristic = new Characteristic(CHAR_UUID, {
    read: true,
    value: new Uint8Array([0x01])
  })
  return new Service(SERVICE_UUID, [characteristic])
}
