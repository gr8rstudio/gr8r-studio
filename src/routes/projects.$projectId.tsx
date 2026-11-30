import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ProjectDetailScreen, type ProjectView } from '../components/project-screens'

const projectViews: ProjectView[] = ['board', 'list', 'table', 'calendar', 'timeline']

export const Route = createFileRoute('/projects/$projectId')({
  validateSearch: (search: Record<string, unknown>) => ({
    view: projectViews.includes(search.view as ProjectView) ? search.view as ProjectView : 'board',
  }),
  component: ProjectRoute,
})

function ProjectRoute() {
  const { projectId } = Route.useParams()
  const { view } = Route.useSearch()
  const navigate = useNavigate({ from: '/projects/$projectId' })
  return <ProjectDetailScreen projectId={projectId} view={view} onViewChange={next => navigate({ search: { view: next } })} />
}
