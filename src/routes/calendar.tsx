import { createFileRoute } from '@tanstack/react-router'
import { CalendarScreen } from '../components/project-screens'

export const Route = createFileRoute('/calendar')({ component: CalendarScreen })
