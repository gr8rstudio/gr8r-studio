import { createFileRoute } from '@tanstack/react-router'
import { MembersScreen } from '../components/directory-screens'

export const Route = createFileRoute('/members')({ component: MembersScreen })
