import { createFileRoute } from '@tanstack/react-router'
import { InboxScreen } from '../components/workspace-screens'

export const Route = createFileRoute('/inbox')({ component: InboxScreen })
