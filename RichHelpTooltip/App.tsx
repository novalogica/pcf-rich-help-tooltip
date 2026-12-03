import * as React from "react";
import { useRef, useState } from "react";
import { FluentProvider, useId, webLightTheme } from "@fluentui/react-components";
import { IInputs } from "./generated/ManifestTypes";
import { ColumnValue, readConfig, resource } from "./lib/config";
import { currentRecord } from "./lib/host";
import { RichHelpTooltip } from "./components/rich-help-tooltip";
import { HelpField } from "./components/help-field";
import { NumberField } from "./components/number-field";
import { ErrorIcon } from "./components/icons";
import { useNumberMetadata } from "./components/use-number-metadata";

export interface AppProps {
    context: ComponentFramework.Context<IInputs>;
    /** Goes up with every updateView whose value the control took (see use-draft). */
    hostTick: number;
    /** A commit the host has not read yet. */
    outputPending: () => boolean;
    onCommit: (value: ColumnValue) => void;
}

/**
 * A key for the editor that changes when the control is shown for another
 * record, so text typed on one and not committed is not written to the next.
 * A new record that gets its id when saved is still the same record:
 * the key stays, and so do the text and the focus.
 */
const useRecordKey = (id: string | null): number => {
    const seen = useRef({ id, key: 0 });
    if (id !== seen.current.id) {
        if (id === null || seen.current.id !== null) {
            seen.current.key++;
        }
        seen.current.id = id;
    }
    return seen.current.key;
};

export const App = ({ context, hostTick, outputPending, onCommit }: AppProps): React.ReactElement => {
    // Read on every render, so it never depends on whether the host hands
    // updateView a new context object or the same one changed in place. The
    // only costly part, sanitizing the help HTML, is cached by that HTML.
    const config = readConfig(context);

    // The app's theme, dark mode included, when the host provides one.
    const theme = context.fluentDesignLanguage?.tokenTheme ?? webLightTheme;

    const getString = (key: string, fallback: string): string => resource(context, key, fallback);

    const openUrl = (url: string): void => {
        context.navigation.openUrl(url);
    };

    // Phone Call quick create from this (saved) record, like the native field.
    // The cast lets Call To through as a party list, which the PCF typings do not allow for.
    const openPhoneCall = (phone: string): void => {
        const record = currentRecord(context);
        if (record === null) {
            return;
        }
        const party = { entityType: record.entityName, id: record.id, name: record.name ?? "" };
        const parameters = { phonenumber: phone, to: [party] } as unknown as { [key: string]: string };
        context.navigation
            .openForm({ entityName: "phonecall", useQuickCreateForm: true, createFromEntity: party }, parameters)
            .catch(() => undefined);
    };

    const { field } = config;
    const number = field.number;
    const host = { tick: hostTick, pending: outputPending };
    const record = currentRecord(context);
    const editorKey = useRecordKey(record?.id ?? null);

    // The number editor's message for text that is not a number, drawn under
    // the row like the form's own messages.
    const [fieldError, setFieldError] = useState<string | null>(null);
    const errorId = useId("rht-error-");

    const { kind, kindResolved, currencySymbol, money } = useNumberMetadata(context, number, record);

    return (
        <FluentProvider theme={theme} className="rht-provider">
            <div className="rht-field-row">
                {number !== null ? (
                    <NumberField
                        key={editorKey}
                        field={field}
                        number={number}
                        kind={kind}
                        kindResolved={kindResolved}
                        currencySymbol={currencySymbol}
                        money={money}
                        host={host}
                        errorId={errorId}
                        onError={setFieldError}
                        getString={getString}
                        onCommit={onCommit}
                    />
                ) : (
                    <HelpField
                        key={editorKey}
                        field={field}
                        host={host}
                        onCommit={onCommit}
                        getString={getString}
                        onPhoneCall={openPhoneCall}
                    />
                )}
                <RichHelpTooltip config={config} getString={getString} openUrl={openUrl} />
            </div>
            {number !== null && fieldError !== null && (
                <div id={errorId} className="rht-field-error" role="alert">
                    <ErrorIcon />
                    <span>{fieldError}</span>
                </div>
            )}
        </FluentProvider>
    );
};
