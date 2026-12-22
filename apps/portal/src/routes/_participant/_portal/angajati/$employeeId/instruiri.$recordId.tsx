import { createFileRoute } from '@tanstack/react-router';

import { EmployeeRecordPage } from '@/features/employees/employee-record-page';

export const Route = createFileRoute(
  '/_participant/_portal/angajati/$employeeId/instruiri/$recordId'
)({
  component: EmployeeRecordRoute,
});

function EmployeeRecordRoute() {
  return <EmployeeRecordPage {...Route.useParams()} />;
}
