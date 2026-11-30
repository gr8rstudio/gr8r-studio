import { createFileRoute } from '@tanstack/react-router'
import { ActivityScreen } from '../components/directory-screens'

export const Route = createFileRoute('/activity')({ component: ActivityScreen })
