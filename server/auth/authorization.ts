export function canAccessOwnResource(userId: string | null, resourceOwnerId: string | null): boolean {
  return typeof userId === 'string' && userId.length > 0 && userId === resourceOwnerId
}
