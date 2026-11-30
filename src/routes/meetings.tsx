import { createFileRoute } from '@tanstack/react-router'
import { MeetingsScreen } from '../components/workspace-screens'

export const Route = createFileRoute('/meetings')({ component: MeetingsScreen })
