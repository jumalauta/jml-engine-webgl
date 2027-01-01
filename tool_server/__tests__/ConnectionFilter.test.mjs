import { describe, test, expect } from '@jest/globals';
import { ConnectionFilter } from '../src/ConnectionFilter.js';

const page = 'http://localhost:5173';

describe('ConnectionFilter', () => {
  test.each([
    ['127.0.0.1', page],
    ['::1', 'http://[::1]:5173'],
    ['::ffff:127.0.0.1', 'http://127.0.0.1:5173'],
    ['127.0.0.1', 'http://0.0.0.0:5173'],
    ['127.0.0.1', 'http://demo.localhost:5173'],
    ['127.0.0.1', undefined]
  ])('allows this computer by default: %s %s', (address, origin) => {
    expect(
      new ConnectionFilter().getRejectReason(address, origin)
    ).toBeUndefined();
  });

  test.each([
    ['203.0.113.5', page],
    ['203.0.113.5', undefined],
    [undefined, page],
    ['127.0.0.1', 'https://example.com'],
    ['127.0.0.1', 'https://localhost.example.com'],
    ['127.0.0.1', 'https://evillocalhost'],
    ['127.0.0.1', 'null'],
    ['127.0.0.1', '']
  ])('rejects others by default: %s %s', (address, origin) => {
    expect(
      new ConnectionFilter().getRejectReason(address, origin)
    ).toBeTruthy();
  });

  test('allows listed clients and origins', () => {
    const filter = new ConnectionFilter(
      '203.0.113.5, 203.0.113.6',
      'my-mac.local'
    );
    expect(filter.getRejectReason('::ffff:203.0.113.6', page)).toBeUndefined();
    expect(
      filter.getRejectReason('203.0.113.5', 'http://my-mac.local:5173')
    ).toBeUndefined();
    expect(filter.getRejectReason('203.0.113.7', page)).toBeTruthy();
    expect(
      filter.getRejectReason('203.0.113.5', 'https://example.com')
    ).toBeTruthy();
  });

  test('allowing all clients still checks the origin', () => {
    const filter = new ConnectionFilter('*');
    expect(filter.getRejectReason('203.0.113.5', page)).toBeUndefined();
    expect(
      filter.getRejectReason('203.0.113.5', 'https://example.com')
    ).toBeTruthy();
  });
});
