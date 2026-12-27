export function savedTripDeleteDialog(confirm: () => void, cancel: () => void) {
  return {
    title: 'Xóa hành trình đã lưu?',
    message: 'Hành trình này sẽ bị xóa khỏi danh sách đã lưu.',
    buttons: [
      { text: 'Hủy', style: 'cancel' as const, onPress: cancel },
      { text: 'Xóa', style: 'destructive' as const, onPress: confirm },
    ],
  };
}

export async function deleteSavedTrip(request: () => Promise<unknown>, onSuccess: () => void | Promise<void>) {
  await request();
  await onSuccess();
}

export function withoutSavedTrip<T extends { id: string }>(page: T[] | undefined, id: string) {
  return page?.filter(trip => trip.id !== id);
}
