import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface WorkflowNameProps {
    initialName?: string;
    onNameChange: (name: string) => void;
}

export const WorkflowName = ({ initialName = "draft", onNameChange }: WorkflowNameProps) => {
    const [searchParams, setSearchParams] = useSearchParams();
    const [name, setName] = useState(() => searchParams.get("workflow") ?? initialName);

    // simple slug for the query param
    const slugify = (s: string) =>
        s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

    // keep the query param in sync with the input
    useEffect(() => {
        const next = new URLSearchParams(searchParams);
        const slug = slugify(name);
        if (slug) next.set("workflow", slug);
        else next.delete("workflow");
        if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
    }, [name, searchParams, setSearchParams]);

    // Update parent component with name changes
    useEffect(() => {
        onNameChange(name);
    }, [name, onNameChange]);

    // Update local state when initialName changes (for editing existing workflows)
    useEffect(() => {
        if (initialName && initialName !== "New Workflow") {
            setName(initialName);
        }
    }, [initialName]);

    return (
        <Badge
            variant="secondary"
            className="p-0 bg-transparent border-0 w-full sm:w-auto"
        >
            <div className="min-w-0">
                <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Name your workflow"
                    className="
            h-8 text-xs
            w-full
            xs:w-[220px]
            sm:w-[260px]
            md:w-[300px]
            lg:w-[360px]
            max-w-full
            focus-visible:ring-0
          "
                />
            </div>
        </Badge>
    );
};