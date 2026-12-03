/**
 * The value handed back to the host. After a commit the host reads it with
 * getOutputs, but an updateView can run first, still carrying the old value;
 * that must not replace the commit before the host has read it.
 */
export class OutputBuffer<T> {
    private value: T;
    private pending = false;

    constructor(initial: T) {
        this.value = initial;
    }

    /**
     * The host's current value, from updateView; ignored while a commit is
     * unread. True when it was taken: the editors may then show it.
     */
    receive(hostValue: T): boolean {
        if (this.pending) {
            return false;
        }
        this.value = hostValue;
        return true;
    }

    commit(value: T): void {
        this.value = value;
        this.pending = true;
    }

    /** A commit the host has not read yet. */
    get isPending(): boolean {
        return this.pending;
    }

    /** For getOutputs: once read, the commit is the host's, and updateView wins again. */
    read(): T {
        this.pending = false;
        return this.value;
    }
}
