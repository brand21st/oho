import { describe, expect, it } from 'vitest'
import { isWhatsAppUserId, resolveContactSendTarget, resolveInboundIdentity } from '../src/index.js'

const USER_ID = 'US.13491208655302741918'

describe('isWhatsAppUserId', () => {
  it('accepts both forms of user ID', () => {
    expect(isWhatsAppUserId(USER_ID)).toBe(true)
    expect(isWhatsAppUserId(`IN.${'1'.repeat(128)}`)).toBe(true)
    expect(isWhatsAppUserId('US.ENT.11815799212886844830')).toBe(true)
  })

  it.each(['15551230000', '+1 (555) 123-0000', '', null, undefined, 'US.', 'USA.13491208655'])(
    'rejects %j',
    (value) => {
      expect(isWhatsAppUserId(value)).toBe(false)
    },
  )
})

describe('resolveInboundIdentity', () => {
  it('reads a sender with only a phone number', () => {
    expect(
      resolveInboundIdentity(
        { from: '919847012345' },
        { profile: { name: ' Anu ' }, wa_id: '919847012345' },
      ),
    ).toEqual({ phone: '+919847012345', waUserId: null, username: null, name: 'Anu' })
  })

  it('reads a sender without a phone number', () => {
    expect(
      resolveInboundIdentity(
        { from_user_id: USER_ID },
        { profile: { name: 'Sheena', username: '@sheena' }, user_id: USER_ID },
      ),
    ).toEqual({ phone: null, waUserId: USER_ID, username: 'sheena', name: 'Sheena' })
  })

  it('keeps both when Meta sends both', () => {
    expect(resolveInboundIdentity({ from: '16505551234', from_user_id: USER_ID })).toMatchObject({
      phone: '+16505551234',
      waUserId: USER_ID,
    })
  })

  it('uses the contact entry when the message has no identity, and the message when they differ', () => {
    expect(resolveInboundIdentity({}, { wa_id: '16505551234', user_id: USER_ID })).toMatchObject({
      phone: '+16505551234',
      waUserId: USER_ID,
    })
    expect(resolveInboundIdentity({ from: '15559990000' }, { wa_id: '16505551234' }).phone).toBe(
      '+15559990000',
    )
  })

  it('never makes a phone number out of a user ID', () => {
    expect(resolveInboundIdentity({ from: 'IN.123456789012' }).phone).toBeNull()
  })

  it('ignores values that are not a phone number or user ID', () => {
    expect(resolveInboundIdentity({ from: 'x', from_user_id: 'garbage' })).toEqual({
      phone: null,
      waUserId: null,
      username: null,
      name: null,
    })
  })
})

describe('resolveContactSendTarget', () => {
  it('prefers the phone number, then the user ID', () => {
    expect(resolveContactSendTarget({ phone: '+919847012345', waUserId: USER_ID })).toBe(
      '+919847012345',
    )
    expect(resolveContactSendTarget({ phone: null, waUserId: USER_ID })).toBe(USER_ID)
    expect(resolveContactSendTarget({ phone: '123', waUserId: USER_ID })).toBe(USER_ID)
  })

  it('returns null when neither can be used', () => {
    expect(resolveContactSendTarget({ phone: null, waUserId: null })).toBeNull()
    expect(resolveContactSendTarget({ phone: '123', waUserId: 'garbage' })).toBeNull()
  })
})
