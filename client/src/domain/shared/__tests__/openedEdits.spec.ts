/** A form writes what its user changed since it opened (NFR-4.2a). */
import { describe, expect, it } from 'vitest'

import { applyMemberEdits, editedFields, memberEdits } from '../openedEdits'

describe('editedFields (NFR-4.2a)', () => {
  it('names only the fields that differ from the ones the form opened with', () => {
    expect(
      editedFields(
        { name: 'Bachalpsee', startsOn: '2026-07-14', endsOn: null },
        { name: 'Bachalpsee', startsOn: '2026-07-15', endsOn: null },
      ),
    ).toEqual({ startsOn: '2026-07-15' })
  })

  it('names nothing for a form saved unchanged', () => {
    expect(
      editedFields({ body: 'Code 4712', title: null }, { body: 'Code 4712', title: null }),
    ).toEqual({})
  })

  it('names a field set to null', () => {
    expect(editedFields({ title: 'Box' }, { title: null as string | null })).toEqual({
      title: null,
    })
  })
})

describe('memberEdits (NFR-4.2a)', () => {
  it('names who was added and who removed', () => {
    expect(memberEdits(['tr-sia', 'tr-leo'], ['tr-sia', 'tr-mia'])).toEqual({
      added: ['tr-mia'],
      removed: ['tr-leo'],
      changed: true,
    })
  })

  it('reads the same people in another order as no change', () => {
    expect(memberEdits(['tr-sia', 'tr-leo'], ['tr-leo', 'tr-sia'])).toEqual({
      added: [],
      removed: [],
      changed: false,
    })
  })

  it('reads everybody as nobody named, and as a change from a named set', () => {
    expect(memberEdits(null, null).changed).toBe(false)
    expect(memberEdits(['tr-sia'], null)).toEqual({ added: [], removed: ['tr-sia'], changed: true })
    expect(memberEdits(null, ['tr-sia'])).toEqual({ added: ['tr-sia'], removed: [], changed: true })
    expect(memberEdits(null, []).changed).toBe(true)
  })
})

describe('applyMemberEdits (NFR-4.2a)', () => {
  const ROSTER = ['tr-sia', 'tr-leo', 'tr-mia', 'tr-tom']

  it('adds and removes only whom the user did, keeping a person added elsewhere', () => {
    expect(applyMemberEdits(ROSTER, ['tr-sia', 'tr-mia'], ['tr-sia'], ['tr-leo'])).toEqual([
      'tr-mia',
      'tr-leo',
    ])
  })

  it('does not add twice a person someone else added too', () => {
    expect(
      applyMemberEdits(ROSTER, ['tr-sia', 'tr-leo'], ['tr-sia'], ['tr-sia', 'tr-leo']),
    ).toEqual(['tr-sia', 'tr-leo'])
  })

  it('keeps everybody when the user chose everybody', () => {
    expect(applyMemberEdits(ROSTER, ['tr-sia', 'tr-mia'], ['tr-sia'], null)).toBeNull()
  })

  it('writes the people named on a choice opened on everybody as they stand', () => {
    expect(applyMemberEdits(ROSTER, null, null, ['tr-sia'])).toEqual(['tr-sia'])
    expect(applyMemberEdits(ROSTER, ['tr-leo'], null, ['tr-sia'])).toEqual(['tr-sia'])
  })

  it('reads a live everybody as the whole roster', () => {
    expect(applyMemberEdits(ROSTER, null, ['tr-sia'], [])).toEqual(['tr-leo', 'tr-mia', 'tr-tom'])
  })

  it('is everybody when the merge names the whole roster', () => {
    expect(
      applyMemberEdits(
        ROSTER,
        ['tr-sia', 'tr-leo', 'tr-mia'],
        ['tr-sia', 'tr-leo'],
        ['tr-sia', 'tr-leo', 'tr-tom'],
      ),
    ).toBeNull()
  })

  it("keeps the user's own choice when the merge would leave nobody", () => {
    expect(applyMemberEdits(ROSTER, ['tr-sia'], ['tr-sia', 'tr-leo'], ['tr-leo'])).toEqual([
      'tr-leo',
    ])
  })
})
