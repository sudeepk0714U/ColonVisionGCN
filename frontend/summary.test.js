import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PDFDocument, PDFName, PDFDict } from 'pdf-lib'
import { summaryPdf } from './src/summary.js'

const jpeg = readFileSync(
  new URL('../dataset/polyps/0b4a70c1-aa5e-467c-9b60-dda2c4cb1315.jpg', import.meta.url),
)
const original = 'data:image/jpeg;base64,' + jpeg.toString('base64')
for (const focus of ['Upper center', 'No distinct peak', 'Unstable under horizontal mirroring']) {
  test('PDF summary for ' + focus, async () => {
    const overlay = focus === 'No distinct peak' ? null : original
    const bytes = await summaryPdf({
      original,
      overlay,
      focus,
      method: 'Multi-layer Grad-CAM',
      mirror_correlation: overlay ? 0.56 : null,
      scores: [
        ['Polyps', 0.98],
        ['Normal cecum', 0.02],
      ],
    })
    const doc = await PDFDocument.load(bytes)
    assert.equal(doc.getPageCount(), 1)
    assert.equal(doc.getTitle(), 'ColonXAI | Study summary')
    assert.equal(
      doc.getPage(0).node.Resources().lookupMaybe(PDFName.of('XObject'), PDFDict).keys().length,
      overlay ? 2 : 1,
    )
  })
}
