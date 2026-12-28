interface ProgressStepsProps {
  currentStep: 0 | 1 | 2 | 3 | 4;
}

const STEPS = [
  { id: 1, label: 'Upload Docs' },
  { id: 2, label: 'Gemini Extract' },
  { id: 3, label: 'Fraud Rules' },
  { id: 4, label: 'Agent Review' },
];

export function ProgressSteps({ currentStep }: ProgressStepsProps) {
  return (
    <div className="steps-bar" aria-label="Analysis progress">
      {STEPS.map((step) => {
        const isDone = currentStep > step.id;
        const isActive = currentStep === step.id;
        return (
          <div
            key={step.id}
            className={`step-item${isDone ? ' done' : ''}${isActive ? ' active' : ''}`}
          >
            <span className="step-num">{isDone ? '✓' : step.id}</span>
            <span>{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}
