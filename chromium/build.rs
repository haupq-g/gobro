fn main(){
    winres::WindowsResource::new().set_icon("../app/icons/icon.ico").set("ProductName","Gobro Chromium").set("FileDescription","Gobro Chromium").compile().unwrap();
}
