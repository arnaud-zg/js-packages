import { Text } from "react-native";

export const CameraView = ({ facing }: { facing: "front" | "back"; zoom?: number }) => (
  <Text testID="native">{facing}</Text>
);
