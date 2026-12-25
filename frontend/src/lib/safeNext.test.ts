import { expect, it } from 'vitest'
import { safeNext } from './safeNext'

it.each([
  ['/app/monitors/3f2a-1', '/app/monitors/3f2a-1'],
  ['/app', '/app'],
  [null, '/app'],
  ['https://evil.example', '/app'],
  ['//evil.example', '/app'],
  ['/app/../../evil', '/app'],
  ['/application', '/app'],
  ['javascript:alert(1)', '/app'],
])('safeNext(%s) is %s', (input, expected) => expect(safeNext(input)).toBe(expected))
