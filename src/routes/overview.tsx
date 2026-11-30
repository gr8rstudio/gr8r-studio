import { createFileRoute } from '@tanstack/react-router'
import { DashboardScreen } from '../components/workspace-screens'

export const Route = createFileRoute('/overview')({ component: DashboardScreen })
