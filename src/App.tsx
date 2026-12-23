import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { RouteError } from '@/components/ErrorBoundary'
import { Spinner } from '@/components/ui/misc'
import HomePage from '@/pages/HomePage'
import ToolPage from '@/pages/ToolPage'
import NotFoundPage from '@/pages/NotFoundPage'

const ToolsIndexPage = lazy(() => import('@/pages/ToolsIndexPage'))
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage'))

const page = (node: ReactNode) => (
  <Suspense
    fallback={
      <div className="flex min-h-[50vh] flex-1 items-center justify-center">
        <Spinner />
      </div>
    }
  >
    {node}
  </Suspense>
)

const router = createBrowserRouter([
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'tools', element: page(<ToolsIndexPage />) },
          { path: 'tools/:toolId', element: <ToolPage /> },
          { path: 'privacy', element: page(<PrivacyPage />) },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
