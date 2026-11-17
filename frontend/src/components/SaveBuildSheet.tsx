import { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type Props = {
  visible: boolean;
  initialName: string;
  canUpdate: boolean;
  onClose: () => void;
  onSave: (name: string, asNew: boolean) => void;
};

export function SaveBuildSheet({ visible, initialName, canUpdate, onClose, onSave }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState(false);

  const submit = (asNew: boolean) => {
    if (!name.trim()) return setError(true);
    onSave(name.trim(), asNew);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={s.flex}>
        <Pressable style={s.backdrop} onPress={onClose} testID="save-sheet-backdrop" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]} testID="save-build-sheet">
          <Text style={s.title}>{canUpdate ? "UPDATE BUILD" : "SAVE BUILD"}</Text>
          <Text style={s.label}>CUSTOMER NAME</Text>
          <TextInput
            testID="customer-name-input"
            value={name}
            onChangeText={(v) => {
              setName(v);
              setError(false);
            }}
            placeholder="e.g. Johnson Residence"
            placeholderTextColor={colors.muted}
            style={[s.input, error && s.inputError]}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => submit(!canUpdate)}
            maxLength={60}
          />
          {error && <Text style={s.error} testID="customer-name-error">ENTER A CUSTOMER NAME.</Text>}
          <View style={s.actions}>
            <View style={s.row}>
              <View style={s.flex1}>
                <BigButton testID="save-build-cancel-button" label="CANCEL" variant="dark" onPress={onClose} />
              </View>
              <View style={s.flex1}>
                <BigButton testID="save-build-confirm-button" label={canUpdate ? "UPDATE" : "SAVE"} onPress={() => submit(false)} />
              </View>
            </View>
            {canUpdate && <BigButton testID="save-build-as-new-button" label="SAVE AS NEW" variant="dark" onPress={() => submit(true)} />}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...({ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const), backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: { backgroundColor: c.surface, borderTopWidth: 2, borderColor: c.border, padding: 16 },
  title: { fontFamily: fonts.display, fontSize: 24, fontWeight: "900", color: c.onSurface, letterSpacing: 1 },
  label: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  input: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 52 },
  inputError: { borderColor: c.error },
  error: { fontFamily: fonts.mono, fontSize: 12, color: c.error, marginTop: 8 },
  actions: { gap: 8, marginTop: 16 },
  row: { flexDirection: "row", gap: 8 },
  flex1: { flex: 1 },
}));
