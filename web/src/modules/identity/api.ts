import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";
import type { UserRoleAssignment } from "../../lib/types";

export function useUserRoles() {
  return useQuery({
    queryKey: ["user-roles"],
    queryFn: async () => {
      const { data } = await apiClient.get<{ data: UserRoleAssignment[] }>("/user-roles");
      return data.data;
    },
  });
}

/**
 * A role change can reach past the user list: becoming a family login
 * unassigns upcoming visits and links client contacts.
 */
function refreshAfterRoleChange(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ["user-roles"] });
  void queryClient.invalidateQueries({ queryKey: ["staff"] });
  void queryClient.invalidateQueries({ queryKey: ["visits"] });
  // Client contacts live under ["service-users", id, "contacts"].
  void queryClient.invalidateQueries({ queryKey: ["service-users"] });
}

export interface UpdateUserRoleInput {
  id: number;
  roles: string[];
  /** For the Family Member role: the clients the login sees. */
  service_user_ids?: number[];
  /** Confirms a staff account's upcoming visits may be unassigned when it becomes a family login. */
  unassign_upcoming?: boolean;
}

export function useUpdateUserRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: UpdateUserRoleInput) => {
      const { data } = await apiClient.patch<{ data: UserRoleAssignment }>(`/user-roles/${id}`, body);
      return data.data;
    },
    onSuccess: () => refreshAfterRoleChange(queryClient),
  });
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  /** One or more — a person gets everything any of their roles allows. */
  roles: string[];
  /** For the Family Member role: the clients the login sees. */
  service_user_ids?: number[];
}

export function useCreateUserRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateUserInput) => {
      const { data } = await apiClient.post<{ data: UserRoleAssignment }>("/user-roles", input);
      return data.data;
    },
    onSuccess: () => refreshAfterRoleChange(queryClient),
  });
}

/** Deactivate blocks sign-in until reactivated; delete removes the account. */
export function useSetUserActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const { data } = await apiClient.patch<{ data: UserRoleAssignment }>(
        `/user-roles/${id}/${active ? "reactivate" : "deactivate"}`,
      );
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["user-roles"] });
      void queryClient.invalidateQueries({ queryKey: ["staff"] });
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await apiClient.delete(`/user-roles/${id}`);
    },
    // Deleting a family login also frees its client contacts.
    onSuccess: () => refreshAfterRoleChange(queryClient),
  });
}
