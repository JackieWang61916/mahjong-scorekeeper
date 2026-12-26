import { showMessage } from './feedback'
import { tr } from './language'
import { matchStore } from '../android/matchFiles'

const routes = {
  home: 'pages/index/index',
  score: 'pages/scoreboard/index',
  history: 'pages/history/index',
} as const

export type Section = keyof typeof routes

let navigating = false
const finish = () => { navigating = false }
const navigationFailed = () => showMessage(tr('页面打开失败，请重试', 'Could not open the page. Try again.'))

function push(url: string) {
  navigating = true
  uni.navigateTo({ url, fail: navigationFailed, complete: finish })
}

export function openMatch(id: string) {
  if (!navigating) push(`/${routes.score}?id=${encodeURIComponent(id)}`)
}

export async function openNewMatch() {
  if (navigating) return
  navigating = true
  try {
    const match = await matchStore.createMatch()
    push(`/${routes.score}?id=${encodeURIComponent(match.id)}`)
  } catch {
    finish()
    showMessage(tr('新建对局失败，请重试', 'Could not create a match. Try again.'))
  }
}

export function setPageTitle(title: string) {
  uni.setNavigationBarTitle({ title })
}

export function goHome() {
  uni.reLaunch({ url: `/${routes.home}` })
}

export async function openSection(section: Section) {
  if (navigating) return
  const route = routes[section]
  const stack = getCurrentPages()
  const index = stack.map((page) => page.route).lastIndexOf(route)
  if (index >= 0) {
    const delta = stack.length - index - 1
    if (delta > 0) {
      navigating = true
      uni.navigateBack({ delta, fail: navigationFailed, complete: finish })
    }
    return
  }
  if (section === 'score') {
    navigating = true
    try {
      const match = await matchStore.selectMatch()
      push(`/${routes.score}?id=${encodeURIComponent(match.id)}`)
    } catch {
      finish()
      showMessage(tr('无法打开对局，请重试', 'Could not open the match. Try again.'))
    }
    return
  }
  push(`/${route}`)
}
