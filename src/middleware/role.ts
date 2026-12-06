import { Request, Response, NextFunction } from "express";

const role = (allowedRole: string[]) => {
    return (req: Request, res: Response, next: NextFunction) => {

        if (!req.user) {
            return res.status(401).json({
                message: "Silakan login terlebih dahulu!"
            });
        }

        if (!allowedRole.includes(req.user.role)) {
            return res.status(403).json({
                message: "Anda tidak memiliki akses!"
            });
        }

        next();
    };
};

export default role;