import { createFileRoute } from '@tanstack/react-router'
import { ProjectsScreen } from '../components/project-screens'

export const Route = createFileRoute('/projects')({ component: ProjectsScreen })
