import { ChangeDetectionStrategy, Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";
import { ToastHost } from "./core/toast";

@Component({
  selector: "tf-root",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, ToastHost],
  template: `<router-outlet /><tf-toasts />`,
})
export class App {}
