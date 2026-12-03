import * as React from "react";
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { App } from "./App";
import { ColumnValue } from "./lib/config";
import { OutputBuffer } from "./lib/output";

export class RichHelpTooltip implements ComponentFramework.ReactControl<IInputs, IOutputs> {
    private notifyOutputChanged: () => void;
    private output = new OutputBuffer<ColumnValue>(null);
    /** Every updateView whose value was taken: the editors show it again (see use-draft). */
    private hostTick = 0;
    private readonly outputPending = (): boolean => this.output.isPending;

    public init(
        _context: ComponentFramework.Context<IInputs>,
        notifyOutputChanged: () => void,
        _state: ComponentFramework.Dictionary,
    ): void {
        this.notifyOutputChanged = notifyOutputChanged;
    }

    public updateView(context: ComponentFramework.Context<IInputs>): React.ReactElement {
        if (this.output.receive((context.parameters.hostColumn?.raw as ColumnValue | undefined) ?? null)) {
            this.hostTick++;
        }

        return React.createElement(App, {
            context,
            hostTick: this.hostTick,
            outputPending: this.outputPending,
            onCommit: (value: ColumnValue) => {
                this.output.commit(value);
                this.notifyOutputChanged();
            },
        });
    }

    public getOutputs(): IOutputs {
        // The generated IOutputs types the mixed type-group loosely; a number
        // column takes a number, and null clears either kind.
        return { hostColumn: this.output.read() as IOutputs["hostColumn"] };
    }

    public destroy(): void {
        // React elements returned from updateView are unmounted by the platform.
    }
}
