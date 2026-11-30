import { createFileRoute } from '@tanstack/react-router'
import { TimelineScreen } from '../components/project-screens'

export const Route = createFileRoute('/timeline')({ component: TimelineScreen })
