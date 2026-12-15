import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

export async function summaryPdf(result) {
  const pdf = await PDFDocument.create()
  pdf.setTitle('ColonXAI | Study summary')
  const page = pdf.addPage([595, 842])
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ink = rgb(0.12, 0.14, 0.15),
    muted = rgb(0.32, 0.35, 0.37),
    accent = rgb(0.62, 0.23, 0.12),
    pale = rgb(0.9, 0.9, 0.88)
  const text = (value, x, y, size = 11, font = regular, color = ink) =>
    page.drawText(value, { x, y, size, font, color })
  const box = (x, y, width, height, color) => page.drawRectangle({ x, y, width, height, color })
  const percent = (p) => (p < 0.001 ? '<0.1%' : p > 0.999 ? '>99.9%' : (100 * p).toFixed(1) + '%')
  const [label, score] = result.scores[0]
  text('ColonXAI', 38, 790, 22, bold)
  text('RESEARCH   /   STUDY SUMMARY', 400, 793, 9, bold, accent)
  box(38, 773, 519, 1, ink)
  text(result.id ? 'Study ' + result.id : 'Unsaved demo', 38, 752, 9, regular, muted)
  text(
    new Date(result.created || Date.now()).toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    448,
    752,
    9,
  )
  text('Highest model score', 38, 716, 11, bold, muted)
  text(label, 38, 683, 25, bold)
  text(percent(score), 443, 683, 21, bold, accent)
  const method = result.method || 'Grad-CAM++'
  for (const [i, src] of [result.original, result.overlay].entries()) {
    const x = 38 + i * 266
    box(x, 456, 253, 190, ink)
    if (src) {
      const img = await pdf.embedJpg(src)
      const { width, height } = img.scaleToFit(253, 190)
      page.drawImage(img, { x: x + (253 - width) / 2, y: 456 + (190 - height) / 2, width, height })
    } else text('No heatmap available', x + 64, 545, 12, regular, pale)
    text(i ? method : 'Original preview', x, 436, 10, bold)
  }
  text('Class scores', 38, 397, 15, bold)
  text('ViT-Small', 506, 398, 10, regular, muted)
  result.scores.forEach(([name, p], i) => {
    const y = 369 - i * 26
    text(name, 38, y)
    box(202, y + 2, 275, 5, pale)
    if (p > 0) box(202, y + 2, 275 * p, 5, i ? muted : accent)
    text(percent(p), 509, y, 11, bold)
  })
  box(38, 213, 519, 1, pale)
  text('Reading the heatmap', 38, 184, 14, bold)
  const unstable = result.focus === 'Unstable under horizontal mirroring'
  text(
    !result.overlay
      ? 'No distinct spatial signal.'
      : unstable
        ? 'The peak shifted under horizontal mirroring. Treat this map as unstable.'
        : result.focus === 'No distinct peak'
          ? 'No distinct peak.'
          : 'Peak response: ' + result.focus,
    38,
    159,
  )
  if (result.mirror_correlation != null)
    text('Mirror correlation: ' + result.mirror_correlation.toFixed(2), 38, 140)
  text(
    'Scores rank six classes. Heatmaps show model influence and do not outline lesions.',
    38,
    108,
    11,
    regular,
    muted,
  )
  text(
    'This analysis cannot establish a diagnosis. Expert review is required.',
    38,
    90,
    11,
    regular,
    muted,
  )
  box(38, 66, 519, 1, pale)
  text('Research use only     /     Keep this file private', 38, 43, 10, bold, accent)
  text('1 / 1', 533, 43, 10)
  return pdf.save()
}
