import { createFileRoute } from '@tanstack/react-router'
import { TeamsScreen } from '../components/directory-screens'

export const Route = createFileRoute('/teams')({ component: TeamsScreen })
