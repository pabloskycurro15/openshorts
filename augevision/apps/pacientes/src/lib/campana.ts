import * as Haptics from "expo-haptics";
/** Vibración corta por cada repetición; más larga al llegar al final. */
export const preparar = () => {};
export const toque = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
export const fin = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
