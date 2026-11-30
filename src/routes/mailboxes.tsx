import { createFileRoute } from '@tanstack/react-router'
import { MailboxesScreen } from '../components/directory-screens'

export const Route = createFileRoute('/mailboxes')({ component: MailboxesScreen })
