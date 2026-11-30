import { createFileRoute } from '@tanstack/react-router'
import { MyTasksScreen } from '../components/workspace-screens'

export const Route = createFileRoute('/my-tasks')({ component: MyTasksScreen })
