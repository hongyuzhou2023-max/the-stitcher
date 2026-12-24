export type Transform = {
  scale: number
  offsetX: number
  offsetY: number
  /** 顺时针角度（度） */
  rotation: number
}

export type Slot = {
  assetId: string | null
  transform: Transform
  /**
   * 仅白底 3:4：照片框相对布局格的缩放（0.4～1），默认 1。
   * 缩小后周围露出更多白边。
   */
  frameScale?: number
  /** 照片底部阴影强度 0～1，0 为关闭 */
  shadow?: number
  /** 自由图层原始宽高比，以及从模板带过来的裁切。位移改为画布内的中心点。 */
  free?: {
    aspect: number
    crop?: Transform
    sourceRect?: Rect
    /** 仅当前图层的裁切锁定比例，缺省为自由取景。 */
    cropRatio?: [number, number]
  }
}

export const FRAME_SCALE_MIN = 0.4
export const FRAME_SCALE_MAX = 1
export const FRAME_SCALE_DEFAULT = 1
export const SHADOW_DEFAULT = 0

export type TemplateA = 'v' | 'h' | 'grid2'

export type ModeA = {
  type: 'A'
  template: TemplateA
  count: 1 | 2 | 3 | 4
  margin: number
  tight: boolean
}

export type ModeB = {
  type: 'B'
  count: 1 | 2 | 3
  gap: number
  tight: boolean
}

export type ModeC = {
  type: 'C'
  ratio: '9:19.5' | '9:16' | 'custom'
  customW: number
  customH: number
}

/** 黑底竖屏 3:4 + 19.5:9 壁纸横条堆叠（对标小红书普通笔记，无需再裁） */
export type ModeD = {
  type: 'D'
  count: 1 | 2 | 3
  gap: number
  tight: boolean
}

/** 竖图加框：单张竖排照片 + 外框留白，画幅 3:4 / 9:16 / 9:19.5 */
export type ModeE = {
  type: 'E'
  ratio: '3:4' | '9:16' | '9:19.5'
  margin: number
  tight: boolean
}

/**
 * 壁纸竖幅：3:4 画布（普通笔记）内左右并排 1:3 / 1:4 竖条。
 * 1:3 最多 2 张，1:4 最多 3 张。
 */
export type ModeF = {
  type: 'F'
  stripRatio: '1:3' | '1:4'
  count: 1 | 2 | 3
  gap: number
  tight: boolean
}

/** 自由拼图按用户指定的像素导出，不从最小图层反推尺寸。 */
export type ModeG = { type: 'G'; width: number; height: number; paper?: string }
export const INSTAGRAM_HEIGHTS = { '4:5': 1350, '3:4': 1440, '1:1': 1080, '1.91:1': 566 } as const
export type ModeH = Omit<ModeA, 'type'> & {
  type: 'H'
  ratio: keyof typeof INSTAGRAM_HEIGHTS
}
export type PageMode = ModeA | ModeB | ModeC | ModeD | ModeE | ModeF | ModeG | ModeH

export function defaultModeH(): ModeH {
  return { ...defaultModeA(), type: 'H', ratio: '4:5', count: 1, margin: 0 }
}

export type Page = {
  id: string
  /** 用户自定义名；null 则按语言显示「拼图 n / Page n」 */
  customName: string | null
  mode: PageMode
  slots: Slot[]
  /** 自定义背景色；未设则按模式默认（A 白，其余黑） */
  backgroundColor?: string
}

export type Asset = {
  id: string
  name: string
  file: File
  width: number
  height: number
  thumb: ImageBitmap
  thumbUrl: string
  thumbBlob: Blob
}

export type Rect = {
  x: number
  y: number
  w: number
  h: number
}

export type LayoutResult = {
  aspectW: number
  aspectH: number
  background: string
  slots: Rect[]
}

/**
 * 导出格式：
 * - png：真无损，但胶片照片体积巨大
 * - jpeg：高质量 92%，与 100% 肉眼无差、体积约缩小 3-5 倍（推荐）
 * - jpeg100：Canvas 满档编码，体积极大，仅特殊需求使用
 */
export type ExportFormat = 'png' | 'jpeg' | 'jpeg100'

/** 高质量 JPEG 的编码质量（视觉无损区间） */
export const JPEG_HQ_QUALITY = 0.92

/**
 * 导出尺寸档位（限制长边像素）：
 * - original：按原图像素密度反推（旧行为，可能得到 6000+ px 巨图）
 * - 4k：长边 ≤ 4096（推荐；小红书上传后会再压缩，超过此尺寸无收益，
 *   且手机端可走单 Canvas 路径，避免分块渲染时内存爆掉导致浏览器崩溃）
 * - 2k：长边 ≤ 2048，最省空间
 */
export type ExportSizePreset = 'original' | '4k' | '2k'

export const EXPORT_SIZE_CAPS: Record<ExportSizePreset, number | null> = {
  original: null,
  '4k': 4096,
  '2k': 2048,
}

export type CanvasLimits = {
  maxSide: number
  maxArea: number
}

export type ExportPreviewItem = {
  name: string
  url: string
  blob: Blob
}

export const DEFAULT_TRANSFORM: Transform = {
  scale: 1,
  offsetX: 0.5,
  offsetY: 0.5,
  rotation: 0,
}

/** iPhone 壁纸竖版约 9:19.5，横置条带为 19.5:9 */
export const WALLPAPER_STRIP_ASPECT = 19.5 / 9

/**
 * 小红书「全屏笔记」安全画幅 9:16。
 * 对标实测：旧壁纸横幅导出 3:4（≈0.75）在全屏笔记里会被左右裁切；
 * 旧全屏竖版 9:19.5（≈0.46）又偏高，会被上下裁切。9:16（0.5625）完整呈现。
 */
export const XHS_FULLSCREEN_ASPECT_W = 9
export const XHS_FULLSCREEN_ASPECT_H = 16

export function createEmptySlots(count: number): Slot[] {
  return Array.from({ length: count }, () => ({
    assetId: null,
    transform: { ...DEFAULT_TRANSFORM },
  }))
}

export function defaultModeA(): ModeA {
  return {
    type: 'A',
    template: 'v',
    count: 2,
    margin: 0.05,
    tight: false,
  }
}

export function defaultModeB(): ModeB {
  return {
    type: 'B',
    count: 2,
    gap: 0.02,
    tight: false,
  }
}

export function defaultModeC(): ModeC {
  return {
    type: 'C',
    ratio: '9:16',
    customW: 9,
    customH: 16,
  }
}

export function defaultModeD(): ModeD {
  return {
    type: 'D',
    count: 2,
    gap: 0.1,
    tight: false,
  }
}

export function defaultModeE(): ModeE {
  return {
    type: 'E',
    ratio: '3:4',
    margin: 0.06,
    tight: false,
  }
}

export function defaultModeF(): ModeF {
  return {
    type: 'F',
    stripRatio: '1:3',
    count: 2,
    gap: 0.04,
    tight: false,
  }
}

/** 壁纸横幅 / 竖幅条间距滑杆上限（%） */
export const WALLPAPER_GAP_MAX_PCT = 20

/** 壁纸竖幅：按竖条比例限制张数 */
export function maxCountForModeF(stripRatio: ModeF['stripRatio']): 2 | 3 {
  return stripRatio === '1:3' ? 2 : 3
}

export function clampModeFCount(
  stripRatio: ModeF['stripRatio'],
  count: number,
): 1 | 2 | 3 {
  const max = maxCountForModeF(stripRatio)
  const n = Math.max(1, Math.min(max, Math.round(count)))
  return n as 1 | 2 | 3
}

export function slotCountForMode(mode: PageMode): number {
  if (mode.type === 'C' || mode.type === 'E') return 1
  if (mode.type === 'G') return 0
  return mode.count
}

export function defaultBackgroundForMode(mode: PageMode): string {
  if (mode.type === 'G') return mode.paper ?? '#FFFFFF'
  return mode.type === 'A' || mode.type === 'H' ? '#FFFFFF' : '#000000'
}
