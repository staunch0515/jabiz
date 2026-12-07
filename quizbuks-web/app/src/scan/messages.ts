import { addMessages } from '@jabiz/client'
import { APP } from '../messages'
import { BRAND } from '../qb/brand'

/** The scanner's texts (Q52), part of the app's namespace `app`. */
const en = {
  scan: {
    open: 'Scan',
    title: 'Scan a code',
    starting: 'Starting the camera…',
    scanning: 'Looking for a code…',
    foreign: `This is not a ${BRAND.names.en} code. Point the camera at the code on the Sponsor's screen or poster.`,
    denied: `${BRAND.names.en} may not use the camera. Allow it in your phone's settings, or scan the code with your phone's camera app.`,
    noCamera: 'No camera was found on this device. Scan the code with your phone\'s camera app instead.',
    unavailable: 'Scanning is not available here. Scan the code with your phone\'s camera app instead.',
    failed: 'The camera could not be started. Try again, or scan the code with your phone\'s camera app.',
    again: 'Try again',
    cancel: 'Close',
    scanAgain: 'Scan again',
    aim: 'Point at the QR code',
    aimCounter: 'A code at the counter: collect a prize',
    aimPoster: 'A code on a poster or a package: open a quiz',
    fromPhoto: 'Choose a photo',
    noCodeInPhoto: 'No code was found in this photo. Try another, or scan with the camera.',
    torchOn: 'Turn the torch on',
    torchOff: 'Turn the torch off',
    typeCode: 'Enter a code',
    typeHint: 'Type or paste the link printed under the code.',
    typeLabel: 'Code',
    typeClose: 'Close',
    typeOpen: 'Open',
    typedForeign: `This is not a ${BRAND.names.en} code. Check the link and try again.`,
  },
}

const zh: typeof en = {
  scan: {
    open: '扫一扫',
    title: '扫码',
    starting: '正在打开相机…',
    scanning: '正在寻找二维码…',
    foreign: `这不是${BRAND.names.zh}的码。请对准发起方屏幕或海报上的码。`,
    denied: `${BRAND.names.zh}没有使用相机的权限。请在手机设置中允许，或用手机自带的相机扫码。`,
    noCamera: '这台设备上没有找到相机。请改用手机自带的相机扫码。',
    unavailable: '这里不能扫码。请改用手机自带的相机扫码。',
    failed: '相机没能打开。请重试，或用手机自带的相机扫码。',
    again: '重试',
    cancel: '关闭',
    scanAgain: '再扫一次',
    aim: '对准二维码',
    aimCounter: '柜台上的码：领奖品',
    aimPoster: '海报、包装上的码：打开知识问答',
    fromPhoto: '从相册选图',
    noCodeInPhoto: '这张图里没有找到二维码。换一张，或者用相机扫。',
    torchOn: '打开手电筒',
    torchOff: '关闭手电筒',
    typeCode: '输入码',
    typeHint: '输入或粘贴码下面印的链接。',
    typeLabel: '码',
    typeClose: '关闭',
    typeOpen: '打开',
    typedForeign: `这不是${BRAND.names.zh}的码。请核对后再试。`,
  },
}

const ja: typeof en = {
  scan: {
    open: 'スキャン',
    title: 'コードを読み取る',
    starting: 'カメラを起動しています…',
    scanning: 'コードを探しています…',
    foreign: `${BRAND.names.ja}のコードではありません。主催者の画面かポスターのコードにカメラを向けてください。`,
    denied: `${BRAND.names.ja}はカメラを使えません。端末の設定で許可するか、端末のカメラアプリで読み取ってください。`,
    noCamera: 'この端末にカメラが見つかりません。端末のカメラアプリで読み取ってください。',
    unavailable: 'ここでは読み取れません。端末のカメラアプリで読み取ってください。',
    failed: 'カメラを起動できませんでした。もう一度試すか、端末のカメラアプリで読み取ってください。',
    again: 'もう一度',
    cancel: '閉じる',
    scanAgain: 'もう一度読み取る',
    aim: 'QR コードに合わせてください',
    aimCounter: 'カウンターのコード：賞品を受け取る',
    aimPoster: 'ポスターやパッケージのコード：クイズを開く',
    fromPhoto: '写真から選ぶ',
    noCodeInPhoto: 'この写真にはコードが見つかりません。別の写真を選ぶか、カメラで読み取ってください。',
    torchOn: 'ライトをつける',
    torchOff: 'ライトを消す',
    typeCode: 'コードを入力',
    typeHint: 'コードの下に印刷されたリンクを入力するか貼り付けてください。',
    typeLabel: 'コード',
    typeClose: '閉じる',
    typeOpen: '開く',
    typedForeign: `${BRAND.names.ja}のコードではありません。確認してもう一度お試しください。`,
  },
}

export const scanMessages = { en, zh, ja }

addMessages(APP, scanMessages)
