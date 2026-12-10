import assert from 'node:assert/strict'
import test from 'node:test'
import {
  collectCatalogueDirectoryFiles,
  normalizeDirectoryInputFiles,
  type DirectoryEntry,
  type DirectoryHandleLike,
} from '../src/admin/catalogueDirectoryPicker.ts'

function fileEntry(name: string, contents: string): DirectoryEntry {
  const file = new File([contents], name, { type: 'image/jpeg' })
  return { kind: 'file', getFile: async () => file }
}

function directoryEntry(entries: Array<[string, DirectoryEntry]>): DirectoryHandleLike {
  return {
    kind: 'directory',
    async *entries() {
      yield* entries
    },
  }
}

test('directory picker collects only reviewed images with paths relative to the chosen Products folder', async () => {
  const root = directoryEntry([
    ['Candle', directoryEntry([
      ['cover.jpeg', fileEntry('cover.jpeg', 'reviewed cover')],
      ['unreviewed.jpeg', fileEntry('unreviewed.jpeg', 'ignore this')],
    ])],
    ['Bouquet', directoryEntry([
      ['detail', directoryEntry([
        ['side.jpeg', fileEntry('side.jpeg', 'reviewed side')],
      ])],
    ])],
    ['notes.txt', fileEntry('notes.txt', 'ignore this')],
  ])

  const selected = await collectCatalogueDirectoryFiles(root, ['Candle/cover.jpeg', 'Bouquet/detail/side.jpeg'])

  assert.deepEqual(selected.map((item) => item.relativePath), ['Candle/cover.jpeg', 'Bouquet/detail/side.jpeg'])
  assert.deepEqual(await Promise.all(selected.map(async (item) => await item.file.text())), ['reviewed cover', 'reviewed side'])
})

test('webkitdirectory fallback strips the selected Products root and ignores ordinary file selections', () => {
  const folderFile = new File(['reviewed'], 'cover.jpeg', { type: 'image/jpeg' }) as File & { webkitRelativePath?: string }
  Object.defineProperty(folderFile, 'webkitRelativePath', { value: 'Products/Candle/cover.jpeg' })
  const ordinaryFile = new File(['not enough path data'], 'cover.jpeg', { type: 'image/jpeg' })

  const selected = normalizeDirectoryInputFiles([folderFile, ordinaryFile], ['Candle/cover.jpeg'])

  assert.equal(selected.length, 1)
  assert.equal(selected[0]?.relativePath, 'Candle/cover.jpeg')
  assert.equal(selected[0]?.file, folderFile)
})
