import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Play,
  Pause,
  MoreHorizontal,
  Edit,
  Trash2,
  Copy,
  GitBranch,
  Clock
} from "lucide-react";

interface WorkflowCardProps {
  workflow: {
    id: number;
    name: string;
    description: string;
    repository: string;
    status: 'active' | 'paused';
    triggers: string[];
    lastRun: string;
    actions: string[];
  };
}

export const WorkflowCard = ({ workflow }: WorkflowCardProps) => {
  const handleToggleStatus = () => {
    // TODO: Implement status toggle
    console.log(`Toggling workflow ${workflow.id} status`);
  };

  const handleEdit = () => {
    // TODO: Navigate to workflow editor
    console.log(`Editing workflow ${workflow.id}`);
  };

  const handleDelete = () => {
    // TODO: Implement delete with confirmation
    console.log(`Deleting workflow ${workflow.id}`);
  };

  const handleDuplicate = () => {
    // TODO: Implement workflow duplication
    console.log(`Duplicating workflow ${workflow.id}`);
  };

  return (
    <Card className="hover:shadow-md transition-shadow bg-card text-card-foreground">
      <CardHeader className="pb-4">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <CardTitle className="text-lg">{workflow.name}</CardTitle>
              <Badge
                variant={workflow.status === 'active' ? 'default' : 'secondary'}
                className={workflow.status === 'active' ? 'bg-[#238636]/20 text-[#238636] border-[#238636]' : ''}
              >
                {workflow.status}
              </Badge>
            </div>
            <CardDescription className="text-sm">
              {workflow.description}
            </CardDescription>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-8 w-8 p-0">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleEdit}>
                <Edit className="mr-2 h-4 w-4" />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleDuplicate}>
                <Copy className="mr-2 h-4 w-4" />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleDelete}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Repository */}
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <GitBranch className="w-4 h-4" />
          <span>{workflow.repository}</span>
        </div>

        {/* Triggers */}
        <div>
          <p className="text-sm font-medium mb-2">Triggers</p>
          <div className="flex flex-wrap gap-1">
            {workflow.triggers.map((trigger, index) => (
              <Badge key={index} variant="outline" className="text-xs">
                {trigger}
              </Badge>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div>
          <p className="text-sm font-medium mb-2">Actions</p>
          <div className="flex flex-wrap gap-1">
            {workflow.actions.map((action, index) => (
              <Badge key={index} variant="secondary" className="text-xs">
                {action}
              </Badge>
            ))}
          </div>
        </div>

        {/* Last Run */}
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Clock className="w-4 h-4" />
          <span>Last run: {workflow.lastRun}</span>
        </div>

        {/* Actions */}
        <div className="flex gap-2 pt-2">
          <Button
            variant={workflow.status === 'active' ? 'outline' : 'default'}
            size="sm"
            onClick={handleToggleStatus}
            className="flex-1"
          >
            {workflow.status === 'active' ? (
              <>
                <Pause className="w-4 h-4 mr-2" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-4 h-4 mr-2" />
                Activate
              </>
            )}
          </Button>
          <Button variant="outline" size="sm" onClick={handleEdit}>
            <Edit className="w-4 h-4 mr-2" />
            Edit
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};