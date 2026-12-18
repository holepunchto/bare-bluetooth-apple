const EventEmitter = require('bare-events')
const binding = require('../binding')
const L2CAPChannel = require('./channel')
const errors = require('./errors')
const {
  checkArray,
  checkBoolean,
  checkBytes,
  checkInteger,
  checkRecord,
  checkUuid
} = require('./check')

const STATES = ['unknown', 'resetting', 'unsupported', 'unauthorized', 'poweredOff', 'poweredOn']

module.exports = exports = class PeripheralManager extends EventEmitter {
  constructor(opts = {}) {
    super()

    checkRecord(opts, 'opts')

    const { showPowerAlert = false } = opts

    checkBoolean(showPowerAlert, 'showPowerAlert')

    this._state = 'unknown'
    this._destroyed = false

    this._handle = binding.serverInit(
      this,
      this._onstatechange,
      this._onaddservice,
      this._onreadrequest,
      this._onwriterequests,
      this._onsubscribe,
      this._onunsubscribe,
      this._onreadytoupdate,
      this._onchannelpublish,
      this._onchannelopen,
      this._onadvertiseerror,
      showPowerAlert
    )
  }

  get state() {
    return this._state
  }

  addService(service) {
    this._throwIfDestroyed()

    const charHandles = []

    for (const char of service.characteristics) {
      let permissions = char.permissions

      if (permissions === null) {
        permissions = 0

        if (char.properties & exports.PROPERTY_READ) {
          permissions |= exports.PERMISSION_READABLE
        }

        if (char.properties & (exports.PROPERTY_WRITE | exports.PROPERTY_WRITE_WITHOUT_RESPONSE)) {
          permissions |= exports.PERMISSION_WRITEABLE
        }
      }

      const uuid = binding.createCBUUID(char.uuid)
      char._handle = binding.createMutableCharacteristic(
        uuid,
        char.properties,
        permissions,
        char.value || undefined
      )
      charHandles.push(char._handle)
    }

    const serviceUuid = binding.createCBUUID(service.uuid)
    const serviceHandle = binding.createMutableService(serviceUuid, service.primary)
    binding.serviceSetCharacteristics(serviceHandle, charHandles)
    binding.serverAddService(this._handle, serviceHandle)
  }

  startAdvertising(opts = {}) {
    checkRecord(opts, 'opts')

    const { name, serviceUUIDs, serviceData } = opts

    if (serviceUUIDs !== null && serviceUUIDs !== undefined) {
      checkArray(serviceUUIDs, 'serviceUUIDs')
      for (const uuid of serviceUUIDs) checkUuid(uuid, 'uuid')
    }

    if (serviceData !== null && serviceData !== undefined) {
      checkRecord(serviceData, 'serviceData')
      for (const [uuid, data] of Object.entries(serviceData)) {
        checkUuid(uuid, 'uuid')
        checkBytes(data, 'data')
      }
    }

    this._throwIfDestroyed()

    const uuids = serviceUUIDs ? serviceUUIDs.map((s) => binding.createCBUUID(s)) : undefined
    binding.serverStartAdvertising(this._handle, name, uuids, serviceData)
  }

  stopAdvertising() {
    this._throwIfDestroyed()

    binding.serverStopAdvertising(this._handle)
  }

  respondToRequest(request, result, data) {
    checkInteger(result, 0, 0xff, 'result')

    if (data !== null && data !== undefined) checkBytes(data, 'data')

    this._throwIfDestroyed()

    binding.serverRespondToRequest(this._handle, request._handle, result, data || undefined)
  }

  updateValue(characteristic, data, centrals) {
    checkBytes(data, 'data')

    if (centrals !== null && centrals !== undefined) checkArray(centrals, 'centrals')

    this._throwIfDestroyed()

    return binding.serverUpdateValue(
      this._handle,
      characteristic._handle,
      data,
      centrals || undefined
    )
  }

  maximumUpdateValueLength(central) {
    this._throwIfDestroyed()

    return binding.serverMaximumUpdateValueLength(central)
  }

  publishChannel(opts = {}) {
    checkRecord(opts, 'opts')

    const { encrypted } = opts
    if (encrypted !== undefined) checkBoolean(encrypted, 'encrypted')

    this._throwIfDestroyed()

    binding.serverPublishChannel(this._handle, encrypted || false)
  }

  unpublishChannel(psm) {
    checkInteger(psm, 0, 0xffff, 'psm')

    this._throwIfDestroyed()

    binding.serverUnpublishChannel(this._handle, psm)
  }

  removeAllServices() {
    this._throwIfDestroyed()

    binding.serverRemoveAllServices(this._handle)
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true
    binding.serverStopAdvertising(this._handle)
    binding.serverRemoveAllServices(this._handle)
    binding.serverDestroy(this._handle)
  }

  [Symbol.dispose]() {
    this.destroy()
  }

  _throwIfDestroyed() {
    if (this._destroyed) throw errors.DESTROYED('PeripheralManager is destroyed')
  }

  [Symbol.for('bare.inspect')]() {
    return {
      __proto__: { constructor: PeripheralManager },
      state: this._state
    }
  }

  _onstatechange(state) {
    this._state = STATES[state] || 'unknown'
    this.emit('stateChange', this._state)
  }

  _onaddservice(serviceHandle, uuid, error) {
    if (error) {
      this.emit('error', errors.SERVICE_ADD_FAILED(error))
      return
    }

    this.emit('serviceAdd', uuid)
  }

  _onreadrequest(requestHandle) {
    this.emit('readRequest', {
      _handle: requestHandle,
      characteristicUuid: binding.requestCharacteristicUuid(requestHandle),
      offset: binding.requestOffset(requestHandle)
    })
  }

  _onwriterequests(requestHandles) {
    const requests = []

    for (let i = 0; i < requestHandles.length; i++) {
      const handle = requestHandles[i]

      requests.push({
        _handle: handle,
        characteristicUuid: binding.requestCharacteristicUuid(handle),
        data: binding.requestData(handle),
        offset: binding.requestOffset(handle)
      })
    }

    this.emit('writeRequest', requests)
  }

  _onsubscribe(centralHandle, characteristicUuid) {
    this.emit('subscribe', centralHandle, characteristicUuid)
  }

  _onunsubscribe(centralHandle, characteristicUuid) {
    this.emit('unsubscribe', centralHandle, characteristicUuid)
  }

  _onreadytoupdate() {
    this.emit('readyToUpdate')
  }

  _onchannelpublish(psm, error) {
    if (error) {
      this.emit('error', errors.CHANNEL_PUBLISH_FAILED(error))
      return
    }

    this.emit('channelPublish', psm)
  }

  _onchannelopen(channelHandle, error) {
    if (error || !channelHandle) {
      this.emit('error', errors.CHANNEL_FAILED(error || 'Channel open failed'))
      return
    }

    const channel = new L2CAPChannel(channelHandle)
    this.emit('channelOpen', channel)
  }

  _onadvertiseerror(error) {
    this.emit('error', errors.ADVERTISE_FAILED(error))
  }
}

exports.STATE_UNKNOWN = binding.STATE_UNKNOWN
exports.STATE_POWERED_ON = binding.STATE_POWERED_ON
exports.STATE_POWERED_OFF = binding.STATE_POWERED_OFF
exports.STATE_RESETTING = binding.STATE_RESETTING
exports.STATE_UNAUTHORIZED = binding.STATE_UNAUTHORIZED
exports.STATE_UNSUPPORTED = binding.STATE_UNSUPPORTED

exports.PROPERTY_READ = binding.PROPERTY_READ
exports.PROPERTY_WRITE_WITHOUT_RESPONSE = binding.PROPERTY_WRITE_WITHOUT_RESPONSE
exports.PROPERTY_WRITE = binding.PROPERTY_WRITE
exports.PROPERTY_NOTIFY = binding.PROPERTY_NOTIFY
exports.PROPERTY_INDICATE = binding.PROPERTY_INDICATE

exports.PERMISSION_READABLE = binding.PERMISSION_READABLE
exports.PERMISSION_WRITEABLE = binding.PERMISSION_WRITEABLE
exports.PERMISSION_READ_ENCRYPTED = binding.PERMISSION_READ_ENCRYPTED
exports.PERMISSION_WRITE_ENCRYPTED = binding.PERMISSION_WRITE_ENCRYPTED

exports.ATT_SUCCESS = binding.ATT_SUCCESS
exports.ATT_INVALID_HANDLE = binding.ATT_INVALID_HANDLE
exports.ATT_READ_NOT_PERMITTED = binding.ATT_READ_NOT_PERMITTED
exports.ATT_WRITE_NOT_PERMITTED = binding.ATT_WRITE_NOT_PERMITTED
exports.ATT_INSUFFICIENT_RESOURCES = binding.ATT_INSUFFICIENT_RESOURCES
exports.ATT_UNLIKELY_ERROR = binding.ATT_UNLIKELY_ERROR
