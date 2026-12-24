// 所有值都按半像素向下取整，让两组按钮和行距在一帧内适应窗口。
export function panelFit(room: number, gaps: number, rows: { lines: number; padding: number }[]) {
  const used = (limit: number) => rows.reduce((sum, row) =>
    sum + 2 * row.lines * Math.min(row.padding, limit), 0)
  // 尽量为每个行距保留 1px。只有超出可用高度才压缩按钮的上下留白。
  let limit = 16
  while (limit > 2 && used(limit) + gaps > room) limit -= 0.5
  const gap = Math.max(0, Math.floor((room - used(limit)) * 2 / Math.max(1, gaps)) / 2)
  return { limit, gap }
}
