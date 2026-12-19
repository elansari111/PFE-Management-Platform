const SORT_FIELD_WHITELIST = {
  projects: {
    id: 'p.id',
    title: 'p.title',
    status: 'p.status',
    startDate: 'p.start_date',
    endDate: 'p.end_date',
    createdAt: 'p.created_at',
    updatedAt: 'p.updated_at',
  },
  tasks: {
    id: 't.id',
    title: 't.title',
    status: 't.status',
    priority: 't.priority',
    dueDate: 't.due_date',
    createdAt: 't.created_at',
    updatedAt: 't.updated_at',
  },
  deliverables: {
    id: 'd.id',
    title: 'd.title',
    type: 'd.type',
    version: 'd.version',
    status: 'd.status',
    submissionDate: 'd.submission_date',
    createdAt: 'd.created_at',
    updatedAt: 'd.updated_at',
  },
  users: {
    id: 'u.id',
    firstName: 'u.first_name',
    lastName: 'u.last_name',
    email: 'u.email',
    role: 'u.role',
    active: 'u.active',
    createdAt: 'u.created_at',
  },
}

export function parsePagination(query, entityKey, defaultSort = 'createdAt') {
  const page = Math.max(0, Number.parseInt(query.page ?? '0', 10) || 0)
  const rawSize = Number.parseInt(query.size ?? '10', 10) || 10
  const size = Math.min(Math.max(1, rawSize), 100)
  const mapping = SORT_FIELD_WHITELIST[entityKey] || {}
  const sortBy = mapping[query.sortBy] || mapping[defaultSort] || 'created_at'
  const direction = String(query.direction || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC'

  return {
    page,
    size,
    offset: page * size,
    sortBy,
    direction,
  }
}

export function buildPageResponse(content, pageNumber, pageSize, totalElements) {
  const totalPages = totalElements === 0 ? 0 : Math.ceil(totalElements / pageSize)
  return {
    content,
    pageNumber,
    pageSize,
    totalElements,
    totalPages,
    first: pageNumber === 0,
    last: totalPages === 0 || pageNumber >= totalPages - 1,
  }
}
