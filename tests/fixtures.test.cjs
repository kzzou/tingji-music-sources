const { test } = require('node:test')
const assert = require('node:assert/strict')
const { wyFixture, mgFixture, retryMetadata } = require('../scripts/refresh-fixtures.cjs')
test('a metadata timeout retries the complete request and preserves a verified result', async () => {
  const waits = []
  let calls = 0
  const value = await retryMetadata(async () => {
    if (++calls === 1) throw Error('request aborted')
    return 'verified'
  }, async ms => waits.push(ms))
  assert.equal(value, 'verified')
  assert.equal(calls, 2)
  assert.deepEqual(waits, [1000])
})
test('metadata retry is bounded and does not retry mismatched songs, rate limits or blocked DNS', async () => {
  for (const [message, attempts] of [['request aborted', 3], ['Public metadata HTTP 503', 3],
    ['Public metadata HTTP 429', 1], ['non-public DNS address blocked', 1], ['Requested track title/artist mismatch', 1]]) {
    let calls = 0
    await assert.rejects(retryMetadata(async () => { calls++; throw Error(message) }, async () => {}), { message })
    assert.equal(calls, attempts)
  }
})
test('WY verifies the returned ID before using first-party metadata', () => {
  assert.throws(() => wyFixture({ code: 200, songs: [{ id: 123, name: 'wrong', artists: [{ name: 'artist' }] }] }))
  const result = wyFixture({ code: 200, songs: [{ id: 186016, name: 'Reference song', artists: [{ name: 'Artist' }], album: { id: 1, name: 'Album' }, duration: 269000 }] })
  assert.equal(result.modern.id, 'wy_186016')
  assert.equal(result.modern.meta.songId, 186016)
  assert.equal(result.modern.interval, '04:29')
})
test('MG requires both real IDs and the requested artist/title', () => {
  assert.throws(() => mgFixture({ code: '000000', songResultData: { resultList: [[{ songId: 1, name: '稻香', singerList: [{ name: '周杰伦' }] }]] } }))
  const result = mgFixture({ code: '000000', songResultData: { resultList: [[{ songId: 'real-song', copyrightId: 'real-copyright', name: '稻香', singerList: [{ name: '周杰伦' }], duration: 223 }]] } })
  assert.equal(result.modern.meta.copyrightId, 'real-copyright')
  assert.equal(result.legacy.songmid, 'real-song')
  assert.equal(result.modern.id, 'mg_real-song')
})
test('requested 知我 reference ID cannot substitute a different artist or song', () => {
  const body = { code: 200, songs: [{ id: 1394167216, name: '知我', artists: [{ name: '国风堂' }, { name: '哦漏' }], duration: 292000 }] }
  assert.equal(wyFixture(body, '1394167216', true).modern.id, 'wy_1394167216')
  body.songs[0].artists = [{ name: 'Another cover singer' }]
  assert.throws(() => wyFixture(body, '1394167216', true), /mismatch/)
})
