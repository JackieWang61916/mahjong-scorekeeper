import { createSSRApp } from 'vue'
import App from './App.vue'
import './styles.css'
import './android-scoreboard.css'

export function createApp() {
  const app = createSSRApp(App)
  return { app }
}
