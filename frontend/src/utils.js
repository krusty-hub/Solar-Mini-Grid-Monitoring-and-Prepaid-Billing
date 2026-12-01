export const copy = {
  meter_offline: 'Meter offline',
  feeder_fault: 'Feeder fault',
  suspected_theft: 'Suspected theft',
}

export const menus = {
  operator: ['Overview', 'Meters', 'Alerts'],
  technician: ['Tickets', 'Meters'],
  admin: ['Overview', 'Meters', 'Alerts', 'Tariffs'],
  customer: ['My meter', 'Top up', 'Transactions'],
}

const money = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' })
export const time = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium', timeZone: 'Africa/Lagos' })
export const dateTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Lagos',
})

export const ngn = amount => money.format(amount / 100000)
export const volt = value => (value == null ? '—' : (value / 1000).toFixed(1))
export const seen = value => (value ? time.format(new Date(value)) : '—')
