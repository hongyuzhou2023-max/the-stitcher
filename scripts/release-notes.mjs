// Included in the studio bundle. Only the changes shown in the review are used.
export function releaseNotes(changes, kind = 'ui', source) {
  if (kind === 'app') return {
    note: '恢复功能版本 V' + source + '，保留当前界面设置。',
    noteEn: 'Restored app V' + source + ' and kept the current interface settings.',
  }
  const areas = {
    desktop: ['电脑端', 'Desktop'], phone: ['手机端', 'Mobile'],
    dark: ['深色主题', 'Dark theme'], light: ['亮色主题', 'Light theme'],
  }
  const fonts = {
    studio: 'Stitcher Han', system: 'the system font', sans: 'the system sans-serif font',
    yahei: 'Microsoft YaHei', song: 'Songti / Georgia', kai: 'Kaiti', round: 'a rounded font', mono: 'a monospace font',
  }
  // Keep related changes in one sentence, even when they move in different directions.
  const groups = [
    {font:'the interface font',size:'interface font size',weight:'interface font weight',tracking:'letter spacing'},
    {title:'title size',titleWeight:'title weight',titleSpacing:'Chinese title spacing'},
    {libraryGap:'photo library row spacing',panelGap:'settings panel row spacing'},
    {actionPadding:'vertical padding on action buttons',modePadding:'vertical padding on mode buttons'},
    {lineHeight:'line height',radius:'the panel corner radius'},
    {background:'the page background',panel:'the sidebar background',stage:'the canvas workspace background'},
    {text:'the main text color',muted:'the secondary text color',accent:'the accent color'},
  ]
  const zh = [], en = []
  if (source) {
    zh.push('恢复界面版本 V' + source + '。')
    en.push('Restored interface V' + source + '.')
  }
  const join = list => list.length < 3 ? list.join(' and ') : list.slice(0,-1).join(', ') + ', and ' + list.at(-1)
  for (const [area, [zhTitle, enTitle]] of Object.entries(areas)) {
    const fields = changes.filter(change => change.area === area)
    if (!fields.length) continue
    const chinese = [], english = []
    for (const group of groups) {
      const items = fields.filter(change => Object.hasOwn(group, change.key))
      if (!items.length) continue
      if (items.length === 2 && items[0].key === 'actionPadding' && items[1].key === 'modePadding') {
        const [action, mode] = items
        const delta = item => Math.sign(item.to - item.from)
        if (delta(action) === delta(mode)) {
          const up = delta(action) > 0
          const same = action.to === mode.to
          const amount = same ? action.to + ' px' : action.to + ' px 和 ' + mode.to + ' px'
          chinese.push('操作按钮和模式按钮的上下留白' + (same ? '均' : '分别') + (up ? '增至 ' : '减至 ') + amount + '。')
          english.push((up ? 'Increased' : 'Reduced') + ' vertical padding to ' + action.to + ' px on action buttons and ' +
            (same ? '' : mode.to + ' px on ') + 'mode buttons.')
          continue
        }
      }
      const clauses = [], phrases = []
      let previous = ''
      for (const {key, title, from, to, unit, fontName} of items) {
        const fixed = typeof to !== 'number'
        const up = to > from
        const suffix = !unit || unit === 'weight' ? '' : unit === '倍' ? '×' : ' ' + unit
        const value = key === 'font' ? fonts[to] : to + suffix
        const zhValue = key === 'font' ? fontName : unit === '倍' ? to + ' 倍' : value
        clauses.push(title + (fixed ? '改为' : up ? '增至' : '减至') + ' ' + zhValue)
        const verb = fixed ? 'set' : up ? 'increased' : 'reduced'
        const prefix = verb === previous ? '' : verb + ' '
        phrases.push(prefix + group[key] + ' to ' + value)
        previous = verb
      }
      chinese.push(clauses.join('，') + '。')
      const sentence = join(phrases)
      english.push(sentence[0].toUpperCase() + sentence.slice(1) + '.')
    }
    zh.push(zhTitle + '\n' + chinese.join(''))
    en.push(enTitle + '\n' + english.join(' '))
  }
  return {note:zh.join('\n\n'), noteEn:en.join('\n\n')}
}
