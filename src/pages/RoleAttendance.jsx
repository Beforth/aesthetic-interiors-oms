import React from 'react';
import { useAuth } from '../context/AuthContext';
import AttendancePage from './AttendancePage';
import EmployeeAttendancePage from './EmployeeAttendancePage';

/**
 * The route's Attendance page. Only the Owner (admin) sees everyone's attendance: who is in, out or on leave, all
 * records and all requests. Every other role (manager, supervisor, employee) gets their own view: their own day,
 * records and requests, nobody else's.
 */
export function RoleAttendance(props) {
  const { currentUser } = useAuth();
  const isOwner = ['owner', 'admin'].includes(String(currentUser?.role || '').toLowerCase());
  return isOwner ? <AttendancePage {...props} /> : <EmployeeAttendancePage />;
}

export default RoleAttendance;
