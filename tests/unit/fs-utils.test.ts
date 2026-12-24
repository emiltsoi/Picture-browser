import { describe, it, expect, afterEach } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { writeFileAtomic } from '../../electron/fs-utils.js'

// Real-filesystem tests: the atomicity guarantee is the whole point of the
// helper, and mocks can't demonstrate it.
describe('writeFileAtomic', () => {
  const tmpDirs: string[] = []

  async function makeDir(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-fsutils-'))
    tmpDirs.push(dir)
    return dir
  }

  afterEach(async () => {
    await Promise.all(tmpDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
  })

  it('leaves exactly the final file with the written content — no temp litter', async () => {
    const dir = await makeDir()
    const target = path.join(dir, 'entry.jpg')

    await writeFileAtomic(target, Buffer.from('jpeg-bytes'))

    expect(await fs.readFile(target)).toEqual(Buffer.from('jpeg-bytes'))
    expect(await fs.readdir(dir)).toEqual(['entry.jpg'])
  })

  it('replaces existing content atomically', async () => {
    const dir = await makeDir()
    const target = path.join(dir, 'entry.jpg')
    await fs.writeFile(target, 'old-content')

    await writeFileAtomic(target, Buffer.from('new-content'))

    expect((await fs.readFile(target)).toString()).toBe('new-content')
    expect(await fs.readdir(dir)).toEqual(['entry.jpg'])
  })

  it('concurrent writes to the same target do not clash over the temp file', async () => {
    const dir = await makeDir()
    const target = path.join(dir, 'entry.jpg')

    await Promise.all([
      writeFileAtomic(target, Buffer.from('payload-a')),
      writeFileAtomic(target, Buffer.from('payload-b')),
    ])

    // One of the two wins the rename race; either outcome is valid content,
    // never a half-written mix, and no temp files survive.
    const content = (await fs.readFile(target)).toString()
    expect(['payload-a', 'payload-b']).toContain(content)
    expect(await fs.readdir(dir)).toEqual(['entry.jpg'])
  })

  it('propagates write failures without littering temp files', async () => {
    const dir = await makeDir()
    // A target whose parent path is a FILE: the tmp write itself fails.
    const blocker = path.join(dir, 'blocker')
    await fs.writeFile(blocker, 'x')
    const badTarget = path.join(blocker, 'entry.jpg')

    await expect(writeFileAtomic(badTarget, Buffer.from('data'))).rejects.toThrow()
    expect((await fs.readdir(dir)).filter((entry) => entry.includes('.tmp-'))).toEqual([])
  })
})
