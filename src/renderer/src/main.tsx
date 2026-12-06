import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { SnakeHud } from './snake/SnakeHud'
import { SnakeOverlay } from './snake/SnakeOverlay'
import './styles.css'

const snakeMode = new URLSearchParams(window.location.search).get('snake')
if (snakeMode === 'overlay') {
  document.documentElement.classList.add('snake-overlay-root')
  document.body.classList.add('snake-overlay-body')
}
if (snakeMode === 'hud') document.body.classList.add('snake-hud-body')

function Root(): React.ReactNode {
  if (snakeMode === 'overlay') return <SnakeOverlay />
  if (snakeMode === 'hud') return <SnakeHud />
  return <App />
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
)
