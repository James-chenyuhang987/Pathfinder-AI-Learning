import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import 'katex/dist/katex.min.css'
import { captureAuthRedirectError } from '@/lib/auth-redirect'

captureAuthRedirectError()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
